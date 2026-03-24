"""
统计与指标相关路由
处理服务韧性指数计算/查询、总部工作台概览等 API

函数清单：
1. _refresh_task_statuses_for_headquarters() - 统计前任务状态重算
2. _submissions_for_store_month() - 查询门店当月提交
3. _year_month() - 时间转 YYYY-MM
4. _compute_store_resilience() - 计算门店月度韧性指标
5. _run_resilience_calculate() - 执行指数批量计算并落库
6. calculate_resilience() - 手动触发月度指数计算
7. get_resilience_list() - 查询指数列表（按总部/月份/店铺筛选）
8. get_resilience_store_history() - 某店铺的指数历史
9. get_headquarters_trends() - 总部月度趋势（AI 维度）
10. get_store_trends() - 店铺月度趋势（AI 维度）
11. get_headquarters_dashboard() - 总部工作台概览
12. get_headquarters_home() - 总部首页聚合数据
13. full_refresh() - 全量刷新统计数据

关键耦合点：
- 通过 task._recalc_task_status 跨模块触发任务状态重算
- 指标计算依赖 task_submission/task_review/appeal 的字段稳定性
- 首页与图表端口大量复用本文件聚合逻辑，变更需回归多角色页面
"""

from datetime import datetime
from decimal import Decimal
from flask import Blueprint, request, jsonify
from sqlalchemy import func

from app import db
from app.models import (
    Store,
    Task,
    TaskSubmission,
    TaskReview,
    ResilienceIndex,
    Feedback,
    User,
    Appeal,
    TaskAcceptance,
)


def _refresh_task_statuses_for_headquarters(headquarters_id: int) -> None:
    """对指定总部下已过截止时间且进行中的任务执行状态重算（可能更新为已完成）。"""
    # 跨模块复用任务状态机，保证统计前的数据口径一致
    from app.routes.task import _recalc_task_status
    now = datetime.utcnow()
    tasks = Task.query.filter(
        Task.headquarters_id == headquarters_id,
        Task.status == 1,
        Task.deleted_at.is_(None),
        Task.deadline.isnot(None),
        Task.deadline < now,
    ).all()
    for t in tasks:
        _recalc_task_status(t.id)
    db.session.commit()

stats_bp = Blueprint('stats', __name__, url_prefix='/api/stats')


def _submissions_for_store_month(store_id, month_str):
    """当月该店的所有提交（未删）。"""
    return TaskSubmission.query.join(Task).filter(
        Task.store_id == store_id,
        TaskSubmission.deleted_at.is_(None),
        Task.deleted_at.is_(None),
        func.date_format(TaskSubmission.created_at, '%Y-%m') == month_str,
    ).all()


def _year_month(dt):
    """辅助函数：将 datetime 转为 'YYYY-MM' 字符串。"""
    if not dt:
        return None
    return dt.strftime('%Y-%m')


def _compute_store_resilience(store_id, month_str):
    """
    计算单店当月：好评率、整改及时率、整改质量提升度。
    权重：好评率40%、整改及时率30%、整改质量提升度30%，综合 0-100 分。
    """
    submissions = _submissions_for_store_month(store_id, month_str)
    if not submissions:
        return {
            # 无暗访提交：默认满分（避免新店/新周期被 0 分拉低）
            'positive_rate': Decimal('1'),
            'rectification_timeliness_rate': Decimal('1'),
            'rectification_quality_improvement': Decimal('1'),
            'comprehensive_index': Decimal('100'),
        }

    # 好评率：改为 AI 综合评分的平均（0-1），不再只看总部审核通过数量
    positive_scores = []
    need_rectify = 0  # 总部审核为需修改(type=2, review_status=2)
    rectified_ok = 0   # 有店长整改(type=3)且 review_status=1
    type3_total = 0
    type3_within_72h = 0

    for sub in submissions:
        reviews = [r for r in sub.reviews if r.deleted_at is None]
        hq_review = next((r for r in reviews if r.type == 2), None)
        mgr_review = next((r for r in reviews if r.type == 3), None)

        # AI 评分（0-100）优先；若历史数据无 ai_score，则回退到用户整体星级(1-5)*20
        if getattr(sub, 'ai_score', None) is not None:
            try:
                positive_scores.append(float(sub.ai_score))
            except (TypeError, ValueError):
                pass
        elif getattr(sub, 'rating_overall', None) is not None:
            try:
                positive_scores.append(float(sub.rating_overall) * 20.0)
            except (TypeError, ValueError):
                pass

        if hq_review:
            if hq_review.review_status == 2 and getattr(hq_review, 'cancelled_at', None) is None:
                need_rectify += 1
        if mgr_review:
            type3_total += 1
            if mgr_review.is_within_72h:
                type3_within_72h += 1
            if mgr_review.review_status == 1:
                rectified_ok += 1

    # AI 综合好评率：平均 ai_score（0-100）映射到 0-1
    if positive_scores:
        avg_ai = sum(positive_scores) / len(positive_scores)
        positive_rate = Decimal(str(avg_ai)) / Decimal('100')  # 映射到 0-1
    else:
        positive_rate = Decimal('1')
    rectification_timeliness_rate = (
        Decimal(type3_within_72h) / type3_total if type3_total else Decimal('1')
    )
    rectification_quality_improvement = (
        Decimal(rectified_ok) / need_rectify if need_rectify else Decimal('1')
    )
    # 综合指数 0-100
    comprehensive = (
        positive_rate * Decimal('0.4') +
        rectification_timeliness_rate * Decimal('0.3') +
        rectification_quality_improvement * Decimal('0.3')
    ) * Decimal('100')
    comprehensive = min(Decimal('100'), max(Decimal('0'), comprehensive))

    return {
        'positive_rate': round(positive_rate, 4),
        'rectification_timeliness_rate': round(rectification_timeliness_rate, 4),
        'rectification_quality_improvement': round(rectification_quality_improvement, 4),
        'comprehensive_index': round(comprehensive, 2),
    }


def _run_resilience_calculate(month: str, headquarters_id=None):
    """
    内部方法：计算并落库指定月份的服务韧性指数（含排名）。
    headquarters_id 为 None 时计算全部店铺。
    返回：stores_calculated 数量。
    """
    query = Store.query.filter_by(deleted_at=None)
    if headquarters_id is not None:
        query = query.filter_by(headquarters_id=headquarters_id)
    stores = query.all()
    now = datetime.utcnow()
    for store in stores:
        r = _compute_store_resilience(store.id, month)
        rec = ResilienceIndex.query.filter_by(
            store_id=store.id,
            calculation_month=month,
            deleted_at=None,
        ).first()
        if rec:
            rec.positive_rate = r['positive_rate']
            rec.rectification_timeliness_rate = r['rectification_timeliness_rate']
            rec.rectification_quality_improvement = r['rectification_quality_improvement']
            rec.comprehensive_index = r['comprehensive_index']
            rec.calculated_at = now
        else:
            rec = ResilienceIndex(
                store_id=store.id,
                calculation_month=month,
                positive_rate=r['positive_rate'],
                rectification_timeliness_rate=r['rectification_timeliness_rate'],
                rectification_quality_improvement=r['rectification_quality_improvement'],
                comprehensive_index=r['comprehensive_index'],
                calculated_at=now,
            )
            db.session.add(rec)
    db.session.commit()
    indices = ResilienceIndex.query.filter_by(
        calculation_month=month,
        deleted_at=None,
    ).order_by(ResilienceIndex.comprehensive_index.desc()).all()
    for idx, rec in enumerate(indices, 1):
        rec.rank = idx
    db.session.commit()
    return len(stores)


@stats_bp.route('/resilience/calculate', methods=['POST'])
def calculate_resilience():
    """
    计算并落库指定月份的服务韧性指数
    参数：JSON {"month": "YYYY-MM"} 或 query month=YYYY-MM；可选 headquarters_id 仅计算该总部下店铺
    返回：计算条数及月份
    """
    data = request.get_json() or {}
    month = data.get('month') or request.args.get('month')
    headquarters_id = data.get('headquarters_id') or request.args.get('headquarters_id', type=int)

    if not month or len(month) != 7 or month[4] != '-':
        return jsonify({'code': 400, 'message': '请提供 month，格式 YYYY-MM'}), 400
    try:
        datetime.strptime(month + '-01', '%Y-%m-%d')
    except ValueError:
        return jsonify({'code': 400, 'message': 'month 格式无效'}), 400

    stores_calculated = _run_resilience_calculate(month, headquarters_id)
    return jsonify({
        'code': 200,
        'message': '计算完成',
        'data': {
            'month': month,
            'stores_calculated': stores_calculated,
        },
    }), 200


@stats_bp.route('/resilience', methods=['GET'])
def get_resilience_list():
    """
    指标查询与展示：列表
    参数：month=YYYY-MM, headquarters_id=, store_id=
    返回：指数列表（含店铺名、排名）
    """
    month = request.args.get('month')
    headquarters_id = request.args.get('headquarters_id', type=int)
    store_id = request.args.get('store_id', type=int)

    query = ResilienceIndex.query.filter_by(deleted_at=None)
    if month:
        query = query.filter_by(calculation_month=month)
    if store_id is not None:
        query = query.filter_by(store_id=store_id)
    if headquarters_id is not None:
        query = query.join(Store, ResilienceIndex.store_id == Store.id).filter(
            Store.headquarters_id == headquarters_id,
            Store.deleted_at.is_(None),
        )

    rows = query.order_by(
        ResilienceIndex.calculation_month.desc(),
        ResilienceIndex.comprehensive_index.desc(),
    ).limit(200).all()

    out = []
    for r in rows:
        store = Store.query.get(r.store_id)
        out.append({
            'id': r.id,
            'store_id': r.store_id,
            'store_name': store.name if store else None,
            'calculation_month': r.calculation_month,
            'positive_rate': float(r.positive_rate),
            'rectification_timeliness_rate': float(r.rectification_timeliness_rate),
            'rectification_quality_improvement': float(r.rectification_quality_improvement),
            'comprehensive_index': float(r.comprehensive_index),
            'rank': r.rank,
            'calculated_at': r.calculated_at.isoformat() if r.calculated_at else None,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@stats_bp.route('/resilience/store/<int:store_id>', methods=['GET'])
def get_resilience_store_history(store_id):
    """
    某店铺的指数历史
    参数：store_id 路径；可选 month= 单月
    返回：该店各月指数列表
    """
    month = request.args.get('month')
    query = ResilienceIndex.query.filter_by(store_id=store_id, deleted_at=None)
    if month:
        query = query.filter_by(calculation_month=month)
    rows = query.order_by(ResilienceIndex.calculation_month.desc()).limit(24).all()

    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 404, 'message': '店铺不存在'}), 404

    out = [{
        'id': r.id,
        'calculation_month': r.calculation_month,
        'positive_rate': float(r.positive_rate),
        'rectification_timeliness_rate': float(r.rectification_timeliness_rate),
        'rectification_quality_improvement': float(r.rectification_quality_improvement),
        'comprehensive_index': float(r.comprehensive_index),
        'rank': r.rank,
        'calculated_at': r.calculated_at.isoformat() if r.calculated_at else None,
    } for r in rows]
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {'store_id': store_id, 'store_name': store.name, 'history': out},
    }), 200


@stats_bp.route('/headquarters/trends', methods=['GET'])
def get_headquarters_trends():
    """
    总部维度与指数趋势：
    - 按月份聚合 AI 维度平均分（菜品/服务/环境/卫生/性价比/安全）
    - 服务韧性综合指数平均值随时间
    - 店铺整改及时率平均值随时间
    参数：headquarters_id（必填）, months（可选，默认 6，表示最近 N 个月）
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    months_limit = request.args.get('months', type=int) or 6
    if not headquarters_id:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    # 近 N 个月的 YYYY-MM 列表
    now = datetime.utcnow()
    month_keys = []
    year = now.year
    month = now.month
    for _ in range(months_limit):
        month_keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    month_keys = list(reversed(month_keys))

    dim_keys = ['dish', 'service', 'environment', 'hygiene', 'value', 'safety']
    dim_labels = {
        'dish': '菜品',
        'service': '服务',
        'environment': '环境',
        'hygiene': '卫生',
        'value': '性价比',
        'safety': '安全',
    }
    dim_sums = {m: {k: 0.0 for k in dim_keys} for m in month_keys}
    dim_counts = {m: {k: 0 for k in dim_keys} for m in month_keys}

    # 聚合 AI 维度分数
    subs = TaskSubmission.query.join(Task).join(Store).filter(
        Store.headquarters_id == headquarters_id,
        TaskSubmission.deleted_at.is_(None),
        Task.deleted_at.is_(None),
        Store.deleted_at.is_(None),
    ).all()

    for sub in subs:
        m = _year_month(sub.created_at)
        if m not in dim_sums:
            continue
        ai_detail = getattr(sub, 'ai_analysis_detail', None)
        if not isinstance(ai_detail, dict):
            continue
        structured = ai_detail.get('material_2_structured') or ai_detail
        dims = structured.get('dimensions') if isinstance(structured, dict) else None
        if not isinstance(dims, dict):
            continue
        for k in dim_keys:
            d = dims.get(k)
            if isinstance(d, dict) and d.get('score') is not None:
                try:
                    score = float(d.get('score'))
                except (TypeError, ValueError):
                    continue
                dim_sums[m][k] += score
                dim_counts[m][k] += 1

    dim_avg_series = {k: [] for k in dim_keys}
    for m in month_keys:
        for k in dim_keys:
            c = dim_counts[m][k]
            dim_avg_series[k].append((dim_sums[m][k] / c) if c else 0.0)

    # 近 N 个月的服务韧性综合指数与整改及时率（取所有店的平均）
    res_rows = ResilienceIndex.query.join(Store).filter(
        Store.headquarters_id == headquarters_id,
        ResilienceIndex.deleted_at.is_(None),
        Store.deleted_at.is_(None),
    ).all()
    idx_sums = {m: {'comp': 0.0, 'timely': 0.0, 'count': 0} for m in month_keys}
    for r in res_rows:
        m = r.calculation_month
        if m not in idx_sums:
            continue
        idx_sums[m]['comp'] += float(r.comprehensive_index or 0)
        idx_sums[m]['timely'] += float(r.rectification_timeliness_rate or 0)
        idx_sums[m]['count'] += 1

    comp_avg = []
    timely_avg = []
    for m in month_keys:
        c = idx_sums[m]['count']
        if c:
            comp_avg.append(idx_sums[m]['comp'] / c)
            timely_avg.append(idx_sums[m]['timely'] / c)
        else:
            comp_avg.append(0.0)
            timely_avg.append(0.0)

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'months': month_keys,
            'dim_labels': dim_labels,
            'avg_dimensions': dim_avg_series,
            'avg_resilience': comp_avg,
            'avg_timely_rate': timely_avg,
        },
    }), 200


@stats_bp.route('/store/trends', methods=['GET'])
def get_store_trends():
    """
    单店维度与指数趋势（门店动态与监控）：
    - 按月份聚合该店 AI 维度平均分（菜品/服务/环境/卫生/性价比/安全）
    - 服务韧性综合指数随时间
    - 整改及时率随时间
    参数：store_id（必填）, months（可选，默认 6）
    """
    store_id = request.args.get('store_id', type=int)
    months_limit = request.args.get('months', type=int) or 6
    if not store_id:
        return jsonify({'code': 400, 'message': 'store_id 不能为空'}), 400

    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 404, 'message': '店铺不存在'}), 404

    now = datetime.utcnow()
    month_keys = []
    year = now.year
    month = now.month
    for _ in range(months_limit):
        month_keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    month_keys = list(reversed(month_keys))

    dim_keys = ['dish', 'service', 'environment', 'hygiene', 'value', 'safety']
    dim_labels = {
        'dish': '菜品',
        'service': '服务',
        'environment': '环境',
        'hygiene': '卫生',
        'value': '性价比',
        'safety': '安全',
    }
    dim_sums = {m: {k: 0.0 for k in dim_keys} for m in month_keys}
    dim_counts = {m: {k: 0 for k in dim_keys} for m in month_keys}

    subs = TaskSubmission.query.join(Task).filter(
        Task.store_id == store_id,
        TaskSubmission.deleted_at.is_(None),
        Task.deleted_at.is_(None),
    ).all()
    for sub in subs:
        m = _year_month(sub.created_at)
        if m not in dim_sums:
            continue
        ai_detail = getattr(sub, 'ai_analysis_detail', None)
        if not isinstance(ai_detail, dict):
            continue
        structured = ai_detail.get('material_2_structured') or ai_detail
        dims = structured.get('dimensions') if isinstance(structured, dict) else None
        if not isinstance(dims, dict):
            continue
        for k in dim_keys:
            d = dims.get(k)
            if isinstance(d, dict) and d.get('score') is not None:
                try:
                    score = float(d.get('score'))
                except (TypeError, ValueError):
                    continue
                dim_sums[m][k] += score
                dim_counts[m][k] += 1

    dim_avg_series = {k: [] for k in dim_keys}
    for m in month_keys:
        for k in dim_keys:
            c = dim_counts[m][k]
            dim_avg_series[k].append((dim_sums[m][k] / c) if c else 0.0)

    # 该店韧性指数与整改及时率（按月取值；无记录则 0）
    res_rows = ResilienceIndex.query.filter(
        ResilienceIndex.store_id == store_id,
        ResilienceIndex.deleted_at.is_(None),
    ).all()
    res_map = {r.calculation_month: r for r in res_rows}
    comp_series = []
    timely_series = []
    for m in month_keys:
        r = res_map.get(m)
        comp_series.append(float(r.comprehensive_index) if r and r.comprehensive_index is not None else 0.0)
        timely_series.append(float(r.rectification_timeliness_rate) if r and r.rectification_timeliness_rate is not None else 0.0)

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'store_id': store_id,
            'store_name': store.name,
            'months': month_keys,
            'dim_labels': dim_labels,
            'avg_dimensions': dim_avg_series,
            'resilience': comp_series,
            'timely_rate': timely_series,
        },
    }), 200


@stats_bp.route('/dashboard', methods=['GET'])
def get_headquarters_dashboard():
    """
    总部工作台概览
    参数：headquarters_id= 必填
    返回：店铺数、任务数（总数/待接单/进行中/已完成/已取消）、待审核提交数
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    stores_count = Store.query.filter_by(headquarters_id=headquarters_id, deleted_at=None).count()

    tasks_total = Task.query.filter_by(headquarters_id=headquarters_id, deleted_at=None).count()
    tasks_pending = Task.query.filter_by(headquarters_id=headquarters_id, status=0, deleted_at=None).count()
    tasks_in_progress = Task.query.filter_by(headquarters_id=headquarters_id, status=1, deleted_at=None).count()
    tasks_done = Task.query.filter_by(headquarters_id=headquarters_id, status=2, deleted_at=None).count()
    tasks_cancelled = Task.query.filter_by(headquarters_id=headquarters_id, status=3, deleted_at=None).count()

    # 待审核提交数：该总部下的任务产生的提交中 status=0
    pending_submissions = TaskSubmission.query.join(Task).filter(
        Task.headquarters_id == headquarters_id,
        Task.deleted_at.is_(None),
        TaskSubmission.deleted_at.is_(None),
        TaskSubmission.status == 0,
    ).count()

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'headquarters_id': headquarters_id,
            'stores_count': stores_count,
            'tasks_total': tasks_total,
            'tasks_pending': tasks_pending,
            'tasks_in_progress': tasks_in_progress,
            'tasks_done': tasks_done,
            'tasks_cancelled': tasks_cancelled,
            'pending_review_count': pending_submissions,
        },
    }), 200


@stats_bp.route('/hq-home', methods=['GET'])
def get_headquarters_home():
    """
    总部首页聚合：工作台统计 + 待申诉数（本总部店铺）+ 最新 5 条任务 + 最新 5 条用户点评
    参数：headquarters_id 必填
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    stores_count = Store.query.filter_by(headquarters_id=headquarters_id, deleted_at=None).count()
    tasks_total = Task.query.filter_by(headquarters_id=headquarters_id, deleted_at=None).count()
    tasks_pending = Task.query.filter_by(headquarters_id=headquarters_id, status=0, deleted_at=None).count()
    tasks_in_progress = Task.query.filter_by(headquarters_id=headquarters_id, status=1, deleted_at=None).count()
    tasks_done = Task.query.filter_by(headquarters_id=headquarters_id, status=2, deleted_at=None).count()
    tasks_cancelled = Task.query.filter_by(headquarters_id=headquarters_id, status=3, deleted_at=None).count()
    pending_submissions = TaskSubmission.query.join(Task).filter(
        Task.headquarters_id == headquarters_id,
        Task.deleted_at.is_(None),
        TaskSubmission.deleted_at.is_(None),
        TaskSubmission.status == 0,
    ).count()

    appeal_pending = db.session.query(func.count(Appeal.id)).join(
        Store, Store.id == Appeal.store_id
    ).filter(
        Appeal.status == Appeal.STATUS_PENDING,
        Appeal.deleted_at.is_(None),
        Store.headquarters_id == headquarters_id,
        Store.deleted_at.is_(None),
    ).scalar() or 0

    recent_tasks_q = Task.query.filter_by(
        headquarters_id=headquarters_id, deleted_at=None
    ).order_by(Task.created_at.desc()).limit(5).all()
    rt_ids = [t.id for t in recent_tasks_q]
    acc_map = {}
    if rt_ids:
        for tid, cnt in db.session.query(
            TaskAcceptance.task_id,
            func.count(TaskAcceptance.id).label('cnt'),
        ).filter(
            TaskAcceptance.deleted_at.is_(None),
            TaskAcceptance.task_id.in_(rt_ids),
        ).group_by(TaskAcceptance.task_id).all():
            acc_map[tid] = cnt

    recent_tasks = [{
        'id': t.id,
        'title': t.title,
        'store_id': t.store_id,
        'store_name': t.store.name if t.store else None,
        'status': t.status,
        'deadline': t.deadline.isoformat() if t.deadline else None,
        'created_at': t.created_at.isoformat() if t.created_at else None,
        'reward_amount': float(t.reward_amount) if t.reward_amount else 0,
        'acceptance_count': acc_map.get(t.id, 0),
        'max_acceptances': t.max_acceptances,
    } for t in recent_tasks_q]

    fb_q = Feedback.query.join(Store, Store.id == Feedback.store_id).filter(
        Store.headquarters_id == headquarters_id,
        Store.deleted_at.is_(None),
        Feedback.deleted_at.is_(None),
    ).order_by(Feedback.created_at.desc()).limit(5).all()
    uids = list({f.user_id for f in fb_q if f.user_id})
    user_map = {}
    if uids:
        user_map = {u.id: u for u in User.query.filter(User.id.in_(uids), User.deleted_at.is_(None)).all()}
    sids = list({f.store_id for f in fb_q})
    smap = {s.id: s for s in Store.query.filter(Store.id.in_(sids), Store.deleted_at.is_(None)).all()} if sids else {}

    recent_feedbacks = []
    for f in fb_q:
        u = user_map.get(f.user_id)
        st = smap.get(f.store_id)
        recent_feedbacks.append({
            'id': f.id,
            'store_id': f.store_id,
            'store_name': st.name if st else None,
            'user_nickname': u.nickname if u else None,
            'content': (f.content or '')[:80] + ('…' if f.content and len(f.content) > 80 else ''),
            'rating': f.rating,
            'created_at': (f.created_at or f.updated_at).isoformat() if (f.created_at or f.updated_at) else None,
        })

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'stats': {
                'headquarters_id': headquarters_id,
                'stores_count': stores_count,
                'tasks_total': tasks_total,
                'tasks_pending': tasks_pending,
                'tasks_in_progress': tasks_in_progress,
                'tasks_done': tasks_done,
                'tasks_cancelled': tasks_cancelled,
                'pending_review_count': pending_submissions,
            },
            'appeal_pending_count': int(appeal_pending),
            'recent_tasks': recent_tasks,
            'recent_feedbacks': recent_feedbacks,
        },
    }), 200


@stats_bp.route('/refresh', methods=['POST'])
def full_refresh():
    """
    全面状态更新：按截止时间更新任务状态 + 当月服务韧性计算。
    参数：JSON 或 query 中 headquarters_id 必填
    """
    data = request.get_json(silent=True) or {}
    headquarters_id = data.get('headquarters_id') or request.args.get('headquarters_id', type=int)
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    try:
        _refresh_task_statuses_for_headquarters(headquarters_id)
    except Exception as e:
        return jsonify({'code': 500, 'message': f'任务状态更新失败: {e}'}), 500

    now = datetime.utcnow()
    current_month = now.strftime('%Y-%m')
    try:
        stores_calculated = _run_resilience_calculate(current_month, headquarters_id)
    except Exception as e:
        return jsonify({'code': 500, 'message': f'韧性指数计算失败: {e}'}), 500

    return jsonify({
        'code': 200,
        'message': '全面刷新完成',
        'data': {
            'headquarters_id': headquarters_id,
            'month': current_month,
            'stores_calculated': stores_calculated,
        },
    }), 200
