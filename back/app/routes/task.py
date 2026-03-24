"""
任务相关路由
处理任务发布、接单、提交、查询等API接口

函数清单：
1. _haversine_km() - 地理距离计算（公里）
2. create_task() - 发布暗访任务（总部）
3. get_task_list() - 获取任务列表（可筛选）
4. get_manager_rectify_tasks() - 店长整改任务列表
5. get_audit_board() - 总部审核看板
6. get_submission_detail_for_manager() - 店长视角提交详情
7. recommend_tasks() - 根据用户画像与 LBS 推送任务列表
8. upload_task_media() - 上传任务素材到 COS
9. _serialize_submission() - 提交记录序列化
10. get_task_submission_detail() - 总部查看单条提交详情
11. get_task_detail() - 获取任务详情（含当前用户接单信息）
12. update_task() - 更新任务信息（总部）
13. accept_task() - 接单任务（用户）
14. submit_task() - 提交任务（用户，含 AI 分析）
15. _submission_stage() - 提交阶段计算（进度态）
16. _recalc_task_status() - 任务状态重算（核心状态机）
17. get_user_tasks() - 获取用户任务列表（我接的/我发布的）

任务推送机制说明（recommend_tasks）：
1. 候选任务范围：仅选择状态为“待接单”、未删除、未停止接单且未过截止时间的任务。
2. 位置过滤（LBS）：
   - 以用户最近一次上报的经纬度（last_latitude/last_longitude）或请求中传入的经纬度为中心，
     使用 Haversine 公式计算与任务位置的直线距离。
   - 距离上限取 min(用户账号的 max_accept_distance、画像中的 max_task_distance、接口参数distance 或默认10km)。
3. 用户资质过滤：
   - 仅推送给评级不低于任务 min_rating_required 的用户（优先使用画像 current_rating，否则用用户 rating）。
4. 兴趣匹配（菜系/口味）：
   - 店铺的菜系/口味字段为 JSON 数组，如 ["川菜","火锅","微辣"]。
   - 用户画像中的 cuisine_preferences 为 JSON 数组，如 ["川菜","赣菜","微辣"]。
   - 计算两者交集的大小，作为兴趣匹配分；匹配越多，排序越靠前。
5. 排序策略：
   - 先按兴趣匹配分（交集大小）降序，再按距离升序，其次按奖励金额降序。
6. 推送记录：
   - 对本次返回的任务，写入 TaskNotification（task_id, user_id, distance），用于后续统计与优化。
   - 同时累加用户画像中的 tasks_pushed 计数。

执行流程：
客户端请求 → 路由函数接收参数 → 参数验证 → 查询任务与用户画像 → 按上述规则筛选/排序 → 记录推送历史 → 返回JSON响应

关键耦合点：
- submit_task 贯穿提交入库、AI分析、质量分计算、通知写入与优惠券发放
- _recalc_task_status 被多个模块复用（task/feedback/stats），属于核心状态机入口
- 上传素材 URL 与前端提交流程强依赖，字段改名需同步小程序
"""

from flask import Blueprint, request, jsonify
from math import radians, sin, cos, asin, sqrt
from datetime import datetime, timedelta
from sqlalchemy import and_
from app import db
from app.models import (
    Task,
    TaskAcceptance,
    TaskSubmission,
    TaskReview,
    User,
    Store,
    UserProfile,
    TaskNotification,
    UserTaskQualityLog,
    UserRatingHistory,
    Appeal,
    Coupon,
)
from app.routes.notification import _serialize_submission_for_manager

# 创建蓝图，url_prefix='/api/tasks'
task_bp = Blueprint('task', __name__, url_prefix='/api/tasks')


def _haversine_km(lat1, lon1, lat2, lon2):
    """
    计算两点之间的大圆距离（单位：公里），输入为经纬度浮点数。
    """
    try:
        lat1, lon1, lat2, lon2 = float(lat1), float(lon1), float(lat2), float(lon2)
    except (TypeError, ValueError):
        return None
    # 地球平均半径（公里）
    R = 6371.0
    rlat1, rlon1, rlat2, rlon2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = rlat2 - rlat1
    dlon = rlon2 - rlon1
    a = sin(dlat / 2.0) ** 2 + cos(rlat1) * cos(rlat2) * sin(dlon / 2.0) ** 2
    c = 2 * asin(sqrt(a))
    return R * c


@task_bp.route('', methods=['POST'])
def create_task():
    """
    发布暗访任务接口
    功能：总部发布新的暗访任务
    调用情况：总部创建任务时调用
    参数：{
        "title": "任务标题",
        "description": "任务描述",
        "store_id": 1,
        "headquarters_id": 1,
        "latitude": 39.9042,
        "longitude": 116.4074,
        "deadline": "2024-12-31 23:59:59",
        "min_rating_required": 4,
        "reward_amount": 50.00
    }
    返回：创建的任务信息
    """
    data = request.get_json() or {}
    title = (data.get('title') or '').strip()
    store_id = data.get('store_id')
    headquarters_id = data.get('headquarters_id')
    latitude = data.get('latitude')
    longitude = data.get('longitude')

    if not title:
        return jsonify({'code': 400, 'message': '任务标题不能为空'}), 400
    if store_id is None:
        return jsonify({'code': 400, 'message': 'store_id 不能为空'}), 400
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400
    if latitude is None or longitude is None:
        return jsonify({'code': 400, 'message': '经纬度不能为空'}), 400
    try:
        lat_f = float(latitude)
        lng_f = float(longitude)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': '经纬度格式无效'}), 400

    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 400, 'message': '店铺不存在'}), 400
    if store.headquarters_id != headquarters_id:
        return jsonify({'code': 403, 'message': '只能为本人所属总部下的店铺发布任务'}), 403

    deadline = data.get('deadline')
    if deadline and isinstance(deadline, str):
        try:
            from datetime import datetime
            deadline = datetime.fromisoformat(deadline.replace('Z', '+00:00'))
        except ValueError:
            deadline = None
    if deadline is not None:
        from datetime import datetime as dt
        if deadline < dt.utcnow():
            return jsonify({'code': 400, 'message': '截止时间不能早于当前时间'}), 400

    max_acceptances = data.get('max_acceptances')
    if max_acceptances is not None:
        try:
            max_acceptances = int(max_acceptances)
            if max_acceptances < 0:
                max_acceptances = None
        except (TypeError, ValueError):
            max_acceptances = None
    accepting_stopped = 0
    if data.get('accepting_stopped') in (True, 1, '1'):
        accepting_stopped = 1

    new_task = Task(
        title=title,
        description=data.get('description') or None,
        store_id=store_id,
        headquarters_id=headquarters_id,
        latitude=lat_f,
        longitude=lng_f,
        deadline=deadline,
        min_rating_required=data.get('min_rating_required', 4) or 4,
        reward_amount=data.get('reward_amount') or 0,
        max_acceptances=max_acceptances,
        accepting_stopped=accepting_stopped
    )
    db.session.add(new_task)
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '任务发布成功',
        'data': {
            'id': new_task.id,
            'title': new_task.title,
            'store_id': new_task.store_id,
            'status': new_task.status,
            'deadline': new_task.deadline.isoformat() if new_task.deadline else None
        }
    }), 200


@task_bp.route('', methods=['GET'])
def get_task_list():
    """
    获取任务列表接口
    功能：根据条件筛选任务列表（LBS附近任务、按状态筛选等）
    调用情况：用户查看附近任务、总部查看任务列表时调用
    参数：URL参数
        - status: 任务状态（0=待接单, 1=进行中, 2=已完成, 3=已取消）
        - latitude: 用户纬度（用于LBS筛选）
        - longitude: 用户经度
        - distance: 搜索半径（公里）
    返回：任务列表
    """
    status = request.args.get('status', type=int)
    headquarters_id = request.args.get('headquarters_id', type=int)
    store_id = request.args.get('store_id', type=int)
    latitude = request.args.get('latitude', type=float)
    longitude = request.args.get('longitude', type=float)
    distance = request.args.get('distance', type=float, default=10)  # 默认10公里

    query = Task.query.filter_by(deleted_at=None)
    if status is not None:
        query = query.filter_by(status=status)
    if headquarters_id is not None:
        query = query.filter_by(headquarters_id=headquarters_id)
    if store_id is not None:
        query = query.filter_by(store_id=store_id)

    tasks = query.order_by(Task.created_at.desc()).limit(50).all()
    # 统计每个任务的当前接单数（未删除的 TaskAcceptance）
    from sqlalchemy import func
    acceptance_counts = db.session.query(
        TaskAcceptance.task_id,
        func.count(TaskAcceptance.id).label('cnt')
    ).filter(TaskAcceptance.deleted_at.is_(None)).group_by(TaskAcceptance.task_id).all()
    count_map = {tid: cnt for tid, cnt in acceptance_counts}

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': [{
            'id': t.id,
            'title': t.title,
            'description': t.description,
            'store_id': t.store_id,
            'store_name': t.store.name if t.store else None,
            'status': t.status,
            'reward_amount': float(t.reward_amount) if t.reward_amount else 0,
            'deadline': t.deadline.isoformat() if t.deadline else None,
            'created_at': t.created_at.isoformat() if t.created_at else None,
            'max_acceptances': t.max_acceptances,
            'accepting_stopped': getattr(t, 'accepting_stopped', 0) or 0,
            'acceptance_count': count_map.get(t.id, 0)
        } for t in tasks]
    }), 200


@task_bp.route('/rectify', methods=['GET'])
def get_manager_rectify_tasks():
    """
    店长：获取需整改的任务列表（用于店铺详情-相关任务）
    参数：manager_id（必填），store_id（可选，筛选某店铺）
    规则：取该店铺下最近的总部审核(type=2)为需修改(review_status=2)且未撤销(cancelled_at 为空)的提交对应任务。
    """
    from sqlalchemy import and_
    manager_id = request.args.get('manager_id', type=int)
    store_id = request.args.get('store_id', type=int)
    if not manager_id:
        return jsonify({'code': 400, 'message': 'manager_id 不能为空'}), 400

    # 只允许查询自己名下店铺
    store_q = Store.query.filter(
        Store.manager_id == manager_id,
        Store.deleted_at.is_(None),
    )
    if store_id:
        store_q = store_q.filter(Store.id == store_id)
    store_ids = [s.id for s in store_q.all()]
    if not store_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200

    # 找到这些店铺下的任务提交，并筛选其最近一条总部审核为需整改
    subs = TaskSubmission.query.join(Task).filter(
        Task.store_id.in_(store_ids),
        Task.deleted_at.is_(None),
        TaskSubmission.deleted_at.is_(None),
    ).order_by(TaskSubmission.created_at.desc()).limit(200).all()

    def _appeal_status_text(a):
        if not a:
            return None
        mp = {
            0: '待处理',
            1: '处理中',
            2: '已裁决-维持原判',
            3: '已裁决-修改评分',
            4: '已裁决-撤销评价',
        }
        return mp.get(a.status) or ('状态 ' + str(a.status))

    out = []
    seen_task_ids = set()
    for sub in subs:
        hq_review = TaskReview.query.filter_by(
            task_submission_id=sub.id,
            type=TaskReview.TYPE_HEADQUARTERS,
            deleted_at=None,
        ).order_by(TaskReview.created_at.desc()).first()
        if not hq_review:
            continue
        if hq_review.review_status != TaskReview.STATUS_NEED_MODIFY:
            continue
        if getattr(hq_review, 'cancelled_at', None) is not None:
            continue
        task = Task.query.filter_by(id=sub.task_id, deleted_at=None).first()
        if not task:
            continue
        if task.id in seen_task_ids:
            continue
        seen_task_ids.add(task.id)
        appeal = Appeal.query.filter_by(task_submission_id=sub.id, deleted_at=None).first()
        out.append({
            'task_id': task.id,
            'task_title': task.title,
            'store_id': task.store_id,
            'store_name': task.store.name if task.store else None,
            'submission_id': sub.id,
            'hq_reviewed_at': hq_review.created_at.isoformat() if hq_review.created_at else None,
            'rectification_standard': hq_review.rectification_standard,
            'hq_review_result_text': '需整改',
            'appeal_id': appeal.id if appeal else None,
            'appeal_status': appeal.status if appeal else None,
            'appeal_status_text': _appeal_status_text(appeal),
            'hq_decision': getattr(appeal, 'hq_decision', None) if appeal else None,
        })
        if len(out) >= 50:
            break

    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@task_bp.route('/audit-board', methods=['GET'])
def get_audit_board():
    """
    总部「审核暗访任务」页：列出本总部全部任务及暗访提交统计，便于按任务进入审核列表。
    有待审核提交的任务排在前面。
    """
    from sqlalchemy import case, func as sa_func

    headquarters_id = request.args.get('headquarters_id', type=int)
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    tasks = Task.query.filter(
        Task.headquarters_id == headquarters_id,
        Task.deleted_at.is_(None),
    ).order_by(Task.created_at.desc()).all()
    task_ids = [t.id for t in tasks]
    if not task_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200

    rows = db.session.query(
        TaskSubmission.task_id,
        sa_func.sum(case((TaskSubmission.status == 0, 1), else_=0)).label('pending'),
        sa_func.count(TaskSubmission.id).label('total'),
    ).filter(
        TaskSubmission.task_id.in_(task_ids),
        TaskSubmission.deleted_at.is_(None),
    ).group_by(TaskSubmission.task_id).all()
    pmap = {r.task_id: (int(r.pending or 0), int(r.total or 0)) for r in rows}

    STATUS_NAMES = ('待接单', '进行中', '已完成', '已取消')
    out = []
    for t in tasks:
        pend, tot = pmap.get(t.id, (0, 0))
        out.append({
            'id': t.id,
            'title': t.title,
            'store_name': t.store.name if t.store else None,
            'status': t.status,
            'status_label': STATUS_NAMES[t.status] if 0 <= t.status < len(STATUS_NAMES) else '—',
            'pending_review_count': pend,
            'submission_total': tot,
        })
    out.sort(key=lambda x: (-x['pending_review_count'], -x['submission_total'], -x['id']))
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@task_bp.route('/submission-detail', methods=['GET'])
def get_submission_detail_for_manager():
    """
    店长：按 task_submission_id 查看暗访提交+AI+总部审核详情（用于店铺详情-需整改任务入口）。
    参数：task_submission_id（必填）, user_id（必填，用于店长鉴权）。
    """
    user_id = request.args.get('user_id', type=int)
    sub_id = request.args.get('task_submission_id', type=int)
    if not user_id or not sub_id:
        return jsonify({'code': 400, 'message': 'user_id 和 task_submission_id 不能为空'}), 400

    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user or user.role_type != 3:
        return jsonify({'code': 403, 'message': '仅店长可查看该详情'}), 403

    sub = TaskSubmission.query.filter_by(id=sub_id, deleted_at=None).first()
    if not sub:
        return jsonify({'code': 404, 'message': '提交不存在'}), 404

    task = Task.query.filter_by(id=sub.task_id, deleted_at=None).first() if sub.task_id else None
    store = Store.query.filter_by(id=task.store_id, deleted_at=None).first() if (task and getattr(task, 'store_id', None)) else None
    if not store or store.manager_id is None or int(store.manager_id) != int(user_id):
        return jsonify({'code': 403, 'message': '无权查看该店铺的暗访详情'}), 403

    out = {
        'id': sub.id,
        'store_id': store.id if store else None,
        'store_name': store.name if store else None,
        'task_id': task.id if task else None,
        'task_title': task.title if task else None,
        'submission': _serialize_submission_for_manager(sub),
    }

    # 附带最近一条总部审核（用于显示“总部点评”块）
    hq_review = TaskReview.query.filter_by(
        task_submission_id=sub.id,
        type=TaskReview.TYPE_HEADQUARTERS,
        deleted_at=None,
    ).order_by(TaskReview.created_at.desc()).first()
    if hq_review:
        out['hq_review'] = {
            'id': hq_review.id,
            'content': hq_review.content,
            'rectification_standard': hq_review.rectification_standard,
            'review_status': hq_review.review_status,
            'created_at': hq_review.created_at.isoformat() if hq_review.created_at else None,
        }

    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@task_bp.route('/recommend', methods=['GET'])
def recommend_tasks():
    """
    根据用户画像与LBS推送任务列表（任务推送接口）
    功能：为指定用户返回一组“更适合TA的待接单任务”，前端用于“任务推荐/任务推送”列表。
    调用情况：用户端任务页加载时调用。
    参数（URL参数）：
        - user_id: 用户ID（必填）
        - latitude, longitude: 可选，若提供则优先作为当前位置；否则使用用户最近一次上报的位置
        - distance: 可选，搜索半径（公里），默认10
        - limit: 可选，返回条数上限，默认20
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400

    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在'}), 404

    # 用户画像（可能不存在）
    profile = UserProfile.query.filter_by(user_id=user_id).first()

    # 参考位置：优先使用请求中的经纬度，其次使用用户最近上报位置
    req_lat = request.args.get('latitude', type=float)
    req_lng = request.args.get('longitude', type=float)
    base_lat = req_lat if req_lat is not None else (float(user.last_latitude) if user.last_latitude is not None else None)
    base_lng = req_lng if req_lng is not None else (float(user.last_longitude) if user.last_longitude is not None else None)
    if base_lat is None or base_lng is None:
        return jsonify({'code': 400, 'message': '缺少用户位置，经纬度不能为空'}), 400

    # 距离上限（公里）：min(用户账号设置、画像中的设置、请求参数、默认10)
    distance_param = request.args.get('distance', type=float, default=10.0) or 10.0
    limits = [distance_param]
    if user.max_accept_distance:
        try:
            limits.append(float(user.max_accept_distance) / 1000.0)
        except (TypeError, ValueError):
            pass
    if profile and profile.max_task_distance:
        try:
            limits.append(float(profile.max_task_distance) / 1000.0)
        except (TypeError, ValueError):
            pass
    max_distance_km = min([d for d in limits if d and d > 0] or [10.0])

    # 用户评级：优先画像 current_rating，否则用户 rating
    user_rating = None
    if profile and profile.current_rating is not None:
        try:
            user_rating = int(profile.current_rating)
        except (TypeError, ValueError):
            user_rating = None
    if user_rating is None and user.rating is not None:
        try:
            user_rating = int(user.rating)
        except (TypeError, ValueError):
            user_rating = None

    # 用户兴趣：菜系/口味偏好（列表）
    cuisine_prefs = []
    if profile and profile.cuisine_preferences:
        if isinstance(profile.cuisine_preferences, list):
            cuisine_prefs = [str(x) for x in profile.cuisine_preferences if x]
        else:
            try:
                import json
                parsed = json.loads(profile.cuisine_preferences)
                if isinstance(parsed, list):
                    cuisine_prefs = [str(x) for x in parsed if x]
            except Exception:
                cuisine_prefs = []

    # 候选任务：状态=待接单、未删除、未停止接单、未过截止时间
    now = datetime.utcnow()
    query = Task.query.filter_by(deleted_at=None, status=0)
    query = query.filter((Task.accepting_stopped == 0) | (Task.accepting_stopped.is_(None)))
    query = query.filter((Task.deadline.is_(None)) | (Task.deadline >= now))
    tasks = query.order_by(Task.created_at.desc()).limit(200).all()

    # 已接单任务ID（不再推送给该用户）
    accepted_task_ids = {
        ta.task_id
        for ta in TaskAcceptance.query.filter_by(user_id=user_id, deleted_at=None).all()
    }

    results = []
    for t in tasks:
        if t.id in accepted_task_ids:
            continue
        # 用户评级不满足任务最低要求则跳过
        if user_rating is not None and t.min_rating_required is not None:
            try:
                if int(user_rating) < int(t.min_rating_required):
                    continue
            except (TypeError, ValueError):
                pass

        dist_km = _haversine_km(base_lat, base_lng, t.latitude, t.longitude)
        if dist_km is None or dist_km > max_distance_km:
            continue

        # 店铺菜系列表
        store = t.store
        store_cuisine = []
        if store and getattr(store, 'cuisine', None):
            if isinstance(store.cuisine, list):
                store_cuisine = [str(x) for x in store.cuisine if x]
            else:
                try:
                    import json
                    parsed = json.loads(store.cuisine)
                    if isinstance(parsed, list):
                        store_cuisine = [str(x) for x in parsed if x]
                except Exception:
                    store_cuisine = []

        # 兴趣匹配分：菜系/口味交集大小
        if cuisine_prefs:
            match_count = len(set(store_cuisine) & set(cuisine_prefs))
        else:
            match_count = 0

        # 简单评分：兴趣匹配 + 距离因子
        # 距离因子：距离越近分越高，这里用 (max_distance_km - dist_km) / max_distance_km 保证 0~1
        distance_factor = max(0.0, (max_distance_km - dist_km) / max_distance_km) if max_distance_km > 0 else 0.0
        # 权重：兴趣匹配权重2，距离权重1
        score = match_count * 2.0 + distance_factor

        results.append({
            'task': t,
            'distance_km': dist_km,
            'match_count': match_count,
            'score': score,
        })

    # 按 score 降序、distance_km 升序、reward_amount 降序排序
    results.sort(key=lambda x: (-x['score'], x['distance_km'], -float(x['task'].reward_amount or 0)))

    limit = request.args.get('limit', type=int, default=20) or 20
    results = results[:limit]

    # 写入 TaskNotification 记录并累加 tasks_pushed
    pushed_count = 0
    for item in results:
        t = item['task']
        dist_km = item['distance_km']
        notif = TaskNotification(task_id=t.id, user_id=user_id, distance=dist_km)
        db.session.add(notif)
        pushed_count += 1
    if pushed_count > 0 and profile:
        profile.tasks_pushed = (profile.tasks_pushed or 0) + pushed_count
    if pushed_count > 0:
        db.session.commit()

    # 构造返回数据
    data_list = []
    for item in results:
        t = item['task']
        dist_km = item['distance_km']
        match_count = item['match_count']
        data_list.append({
            'id': t.id,
            'title': t.title,
            'description': t.description,
            'store_id': t.store_id,
            'store_name': t.store.name if t.store else None,
            'status': t.status,
            'reward_amount': float(t.reward_amount) if t.reward_amount else 0,
            'deadline': t.deadline.isoformat() if t.deadline else None,
            'created_at': t.created_at.isoformat() if t.created_at else None,
            'min_rating_required': t.min_rating_required,
            'max_acceptances': t.max_acceptances,
            'accepting_stopped': getattr(t, 'accepting_stopped', 0) or 0,
            'distance_km': round(dist_km, 2) if dist_km is not None else None,
            'cuisine_match_count': match_count,
        })

    # 推送前校验：资料不完整时提示前端可引导用户完善（仍返回列表）
    profile_incomplete = False
    if not profile:
        profile_incomplete = True
    elif not user.address and user.last_latitude is None and user.last_longitude is None:
        profile_incomplete = True

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': data_list,
        'profile_incomplete': profile_incomplete,
    }), 200


@task_bp.route('/upload-media', methods=['POST'])
def upload_task_media():
    """
    暗访任务媒体上传：将图片或视频上传到腾讯云 COS，返回公网 URL。
    调用情况：任务提交页在上传图片/视频后、提交表单前调用，拿到 URL 后放入 image_urls/video_urls 再 POST /api/tasks/:id/submit。
    参数：multipart/form-data，file 为文件，type 为 image 或 video（可选，用于目录区分）
    返回：{ code: 200, data: { url: "https://..." } }
    """
    from flask import current_app
    from werkzeug.utils import secure_filename
    import uuid
    import os

    f = request.files.get('file')
    if not f or not f.filename:
        return jsonify({'code': 400, 'message': '请选择文件'}), 400

    media_type = (request.form.get('type') or 'image').lower()
    if media_type not in ('image', 'video'):
        media_type = 'image'
    ext = (f.filename.rsplit('.', 1)[-1] or '').lower()
    if not ext:
        ext = 'jpg' if media_type == 'image' else 'mp4'
    user_id = request.form.get('user_id', type=int) or 0
    key = 'task_uploads/%s/%s/%s.%s' % (user_id, uuid.uuid4().hex[:16], uuid.uuid4().hex[:8], ext)

    try:
        # 上传与业务提交流程解耦：先拿 URL，主提交流程再统一入库
        from app.services.cos_client import upload_file_to_cos
        url = upload_file_to_cos(
            bucket=None,
            key=key,
            fileobj=f.stream,
            content_type=f.content_type or (('image/' + ext) if media_type == 'image' else ('video/' + ext)),
        )
    except Exception as e:
        current_app.logger.warning('upload_task_media fail: %s', e)
        return jsonify({'code': 500, 'message': '上传失败'}), 500

    return jsonify({'code': 200, 'message': '上传成功', 'data': {'url': url}}), 200


def _serialize_submission(sub):
    """序列化单条提交，含 reviews。"""
    reviews = TaskReview.query.filter_by(task_submission_id=sub.id, deleted_at=None)\
        .order_by(TaskReview.created_at.asc()).all()
    return {
        'id': sub.id,
        'user_id': sub.user_id,
        'task_acceptance_id': sub.task_acceptance_id,
        'audio_url': sub.audio_url,
        'video_url': sub.video_url,
        'image_urls': getattr(sub, 'image_urls', None),
        'video_urls': getattr(sub, 'video_urls', None),
        'user_comment': getattr(sub, 'user_comment', None),
        'rating_overall': float(sub.rating_overall) if getattr(sub, 'rating_overall', None) is not None else None,
        'rating_detail': getattr(sub, 'rating_detail', None),
        'ai_analysis_summary': sub.ai_analysis_summary,
        'ai_analysis_detail': getattr(sub, 'ai_analysis_detail', None),
        'ai_score': float(sub.ai_score) if sub.ai_score is not None else None,
        'status': sub.status,
        'created_at': sub.created_at.isoformat() if sub.created_at else None,
        'reviews': [{
            'id': r.id, 'type': r.type, 'reviewer_id': r.reviewer_id,
            'content': r.content, 'rectification_standard': r.rectification_standard,
            'review_status': r.review_status,
            'score': float(r.score) if r.score is not None else None,
            'created_at': r.created_at.isoformat() if r.created_at else None
        } for r in reviews]
    }


@task_bp.route('/<int:task_id>/submissions/<int:submission_id>', methods=['GET'])
def get_task_submission_detail(task_id, submission_id):
    """
    获取任务下某条暗访提交详情（总部审核详情页用）
    返回：任务简要信息 + 该条提交完整信息（含 AI 多维度 dimensions）
    """
    task = Task.query.filter_by(id=task_id, deleted_at=None).first()
    if not task:
        return jsonify({'code': 404, 'message': '任务不存在'}), 404
    sub = TaskSubmission.query.filter_by(
        id=submission_id, task_id=task_id, deleted_at=None
    ).first()
    if not sub:
        return jsonify({'code': 404, 'message': '该提交不存在'}), 404
    store = task.store
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'task': {
                'id': task.id,
                'title': task.title,
                'description': task.description,
                'store_id': task.store_id,
                'store_name': store.name if store else None,
                'status': task.status,
                'deadline': task.deadline.isoformat() if task.deadline else None,
                'reward_amount': float(task.reward_amount) if task.reward_amount is not None else None,
            },
            'submission': _serialize_submission(sub),
        }
    }), 200


@task_bp.route('/<int:task_id>', methods=['GET'])
def get_task_detail(task_id):
    """
    获取任务详情接口
    功能：获取单个任务的详细信息，含该任务下的提交记录及审核记录；可选 user_id 时返回当前用户的接单信息（my_acceptance），便于提交页拿到 task_acceptance_id
    参数：task_id（路径），user_id（可选，查询参数）
    返回：任务详细信息 + submissions；若传 user_id 且该用户已接单则带 my_acceptance: { id: task_acceptance_id }
    """
    task = Task.query.filter_by(id=task_id, deleted_at=None).first()
    if not task:
        return jsonify({'code': 404, 'message': '任务不存在'}), 404
    user_id_param = request.args.get('user_id', type=int)

    submissions = TaskSubmission.query.filter_by(task_id=task_id, deleted_at=None)\
        .order_by(TaskSubmission.created_at.desc()).all()
    submissions_data = []
    for sub in submissions:
        reviews = TaskReview.query.filter_by(task_submission_id=sub.id, deleted_at=None)\
            .order_by(TaskReview.created_at.asc()).all()
        submissions_data.append({
            'id': sub.id,
            'user_id': sub.user_id,
            'task_acceptance_id': sub.task_acceptance_id,
            'audio_url': sub.audio_url,
            'video_url': sub.video_url,
            'image_urls': getattr(sub, 'image_urls', None),
            'video_urls': getattr(sub, 'video_urls', None),
            'user_comment': getattr(sub, 'user_comment', None),
            'rating_overall': float(sub.rating_overall) if getattr(sub, 'rating_overall', None) is not None else None,
            'rating_detail': getattr(sub, 'rating_detail', None),
            'ai_analysis_summary': sub.ai_analysis_summary,
            'ai_analysis_detail': getattr(sub, 'ai_analysis_detail', None),
            'ai_score': float(sub.ai_score) if sub.ai_score is not None else None,
            'status': sub.status,
            'created_at': sub.created_at.isoformat() if sub.created_at else None,
            'reviews': [{
                'id': r.id,
                'type': r.type,
                'reviewer_id': r.reviewer_id,
                'content': r.content,
                'rectification_standard': r.rectification_standard,
                'review_status': r.review_status,
                'score': float(r.score) if r.score is not None else None,
                'created_at': r.created_at.isoformat() if r.created_at else None
            } for r in reviews]
        })

    resp = {
        'code': 200,
        'message': '获取成功',
        'data': {
            'id': task.id,
            'title': task.title,
            'description': task.description,
            'store_id': task.store_id,
            'store_name': task.store.name if task.store else None,
            'headquarters_id': task.headquarters_id,
            'status': task.status,
            'latitude': float(task.latitude) if task.latitude else None,
            'longitude': float(task.longitude) if task.longitude else None,
            'reward_amount': float(task.reward_amount) if task.reward_amount else 0,
            'deadline': task.deadline.isoformat() if task.deadline else None,
            'min_rating_required': task.min_rating_required,
            'created_at': task.created_at.isoformat() if task.created_at else None,
            'max_acceptances': task.max_acceptances,
            'accepting_stopped': getattr(task, 'accepting_stopped', 0) or 0,
            'acceptance_count': TaskAcceptance.query.filter_by(task_id=task_id, deleted_at=None).count(),
            'submissions': submissions_data
        }
    }
    if user_id_param:
        acc = TaskAcceptance.query.filter_by(task_id=task_id, user_id=user_id_param, deleted_at=None).first()
        if acc:
            resp['data']['my_acceptance'] = {'id': acc.id}
    return jsonify(resp), 200


@task_bp.route('/<int:task_id>', methods=['PUT'])
def update_task(task_id):
    """
    更新任务接口
    功能：总部修改任务信息或取消任务（status=3）
    调用情况：总部编辑任务、取消任务时调用
    参数：JSON 部分字段可选
        - title, description, deadline, min_rating_required, reward_amount
        - status: 0=待接单, 1=进行中, 2=已完成, 3=已取消
    返回：更新后的任务信息
    """
    data = request.get_json() or {}

    task = Task.query.filter_by(id=task_id, deleted_at=None).first()
    if not task:
        return jsonify({'code': 404, 'message': '任务不存在'}), 404

    if 'title' in data and data['title'] is not None:
        title = (data['title'] or '').strip()
        if not title:
            return jsonify({'code': 400, 'message': '任务标题不能为空'}), 400
        task.title = title
    if 'description' in data:
        task.description = data['description']
    if 'deadline' in data:
        dl = data['deadline']
        if dl is None:
            task.deadline = None
        elif isinstance(dl, str):
            try:
                from datetime import datetime
                new_deadline = datetime.fromisoformat(dl.replace('Z', '+00:00'))
                if new_deadline < datetime.utcnow():
                    return jsonify({'code': 400, 'message': '截止时间不能早于当前时间'}), 400
                task.deadline = new_deadline
            except ValueError:
                pass
    if 'min_rating_required' in data and data['min_rating_required'] is not None:
        task.min_rating_required = int(data['min_rating_required'])
    if 'reward_amount' in data and data['reward_amount'] is not None:
        try:
            task.reward_amount = float(data['reward_amount'])
        except (TypeError, ValueError):
            pass
    if 'status' in data and data['status'] is not None:
        s = data['status']
        if s not in (0, 1, 2, 3):
            return jsonify({'code': 400, 'message': 'status 应为 0/1/2/3'}), 400
        task.status = s
    if 'max_acceptances' in data:
        v = data['max_acceptances']
        if v is None:
            task.max_acceptances = None
        else:
            try:
                n = int(v)
                task.max_acceptances = n if n >= 0 else None
            except (TypeError, ValueError):
                pass
    if 'accepting_stopped' in data:
        task.accepting_stopped = 1 if data['accepting_stopped'] in (True, 1, '1') else 0

    # 若修改了状态/最大接单数/停止接单，有可能触发“已完成”条件，尝试重算任务状态
    if any(k in data for k in ('status', 'max_acceptances', 'accepting_stopped')):
        _recalc_task_status(task_id)

    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '更新成功',
        'data': {
            'id': task.id,
            'title': task.title,
            'status': task.status,
            'deadline': task.deadline.isoformat() if task.deadline else None
        }
    }), 200


@task_bp.route('/<int:task_id>/accept', methods=['POST'])
def accept_task(task_id):
    """
    接单任务接口（含最大接单人数、停止接单校验，行锁防并发超员）
    参数：{"user_id": 2}
    返回：接单记录信息；人数已满或已停止接单时 400
    """
    data = request.get_json() or {}
    user_id = data.get('user_id')
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400

    try:
        # 核心并发区：容量校验与插入接单记录必须处于同一事务窗口
        # 行级锁：同一任务同一时刻只有一个接单请求能通过校验并插入
        task = Task.query.filter_by(id=task_id, deleted_at=None).with_for_update().first()
        if not task:
            return jsonify({'code': 404, 'message': '任务不存在'}), 404
        if getattr(task, 'accepting_stopped', 0):
            return jsonify({'code': 400, 'message': '该任务已停止接单'}), 400
        existing = TaskAcceptance.query.filter_by(task_id=task_id, user_id=user_id, deleted_at=None).first()
        if existing:
            return jsonify({'code': 400, 'message': '您已经接过此任务'}), 400
        # 同一用户最多同时接 3 个“未完成任务”（排除任务已完成/已取消）
        active_count = TaskAcceptance.query.join(
            Task,
            and_(
                Task.id == TaskAcceptance.task_id,
                Task.deleted_at.is_(None),
            ),
        ).filter(
            TaskAcceptance.user_id == user_id,
            TaskAcceptance.deleted_at.is_(None),
            Task.status.notin_([2, 3]),
        ).count()
        if active_count >= 3:
            return jsonify({'code': 400, 'message': '您当前最多可同时接取 3 个未完成任务'}), 400
        count = TaskAcceptance.query.filter_by(task_id=task_id, deleted_at=None).count()
        max_acc = getattr(task, 'max_acceptances', None)
        if max_acc is not None and max_acc > 0 and count >= max_acc:
            return jsonify({'code': 400, 'message': '任务人数已满'}), 400

        acceptance = TaskAcceptance(
            task_id=task_id,
            user_id=user_id,
            status=0
        )
        task.status = 1
        db.session.add(acceptance)
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        raise e

    return jsonify({
        'code': 200,
        'message': '接单成功',
        'data': {
            'id': acceptance.id,
            'task_id': acceptance.task_id,
            'status': acceptance.status,
            'accepted_at': acceptance.accepted_at.isoformat() if acceptance.accepted_at else None
        }
    }), 200


@task_bp.route('/<int:task_id>/submit', methods=['POST'])
def submit_task(task_id):
    """
    提交任务接口
    功能：用户提交完成的暗访任务（上传图片/视频/录音 + 问卷打分 + 文本点评）
    调用情况：用户完成暗访，在小程序提交问卷和多媒体材料后调用
    参数示例（JSON）：
    {
        "user_id": 2,
        "task_acceptance_id": 1,
        "image_urls": ["https://.../img1.jpg", "https://.../img2.jpg"],
        "video_urls": ["https://.../v1.mp4"],
        "audio_url": "https://.../audio.mp3",             # 可选，兼容录音方案
        "video_url": "https://.../main_video.mp4",        # 可选，早期单视频字段
        "file_size": 1024000,                             # 可选
        "duration": 120,                                  # 可选
        "original_filename": "recording.mp3",             # 可选
        "user_comment": "整体不错，服务还有提升空间",        # 问卷后的开放式主观点评
        "rating_overall": 4.2,                            # 可选，若不传后端可按rating_detail推算
        "rating_detail": {                                # 问卷打分结果（多维度 + 小项）
            "dish": {
                "score": 4,
                "variety": 4,
                "presentation": 4,
                "portion": 4,
                "taste": 5,
                "speed": 4
            },
            "service": {
                "score": 5,
                "response": 5,
                "initiative": 5,
                "attitude": 5,
                "professionalism": 4
            },
            "hygiene": {
                "score": 4,
                "table": 4,
                "floor": 4,
                "tableware": 4,
                "kitchen": 4,
                "restroom": 3
            },
            "environment": {
                "score": 4,
                "queue": 4,
                "decor": 4,
                "noise": 3,
                "comfort": 4
            },
            "value": {
                "score": 4,
                "price": 4,
                "portion_value": 4,
                "discount": 3
            },
            "safety": {
                "score": 4,
                "food_safety": 4,
                "compliance": 4
            }
        }
    }
    返回：提交记录信息（待审核）
    """
    data = request.get_json() or {}

    # 若任务已取消，则不允许再提交材料（已提交的不受影响）
    task = Task.query.filter_by(id=task_id, deleted_at=None).first()
    if not task:
        return jsonify({'code': 404, 'message': '任务不存在'}), 404
    if task.status == 3:  # 已取消
        return jsonify({'code': 400, 'message': '任务已取消，无法再提交'}), 400
    user_id = data.get('user_id')
    task_acceptance_id = data.get('task_acceptance_id')
    if not user_id or not task_acceptance_id:
        return jsonify({'code': 400, 'message': 'user_id 与 task_acceptance_id 不能为空'}), 400

    image_urls = data.get('image_urls') or []
    video_urls = data.get('video_urls') or []
    # 兼容旧字段：audio_url / video_url（主文件）
    audio_url = data.get('audio_url')
    video_url = data.get('video_url')

    user_comment = data.get('user_comment') or data.get('comment') or None
    rating_detail = data.get('rating_detail') or data.get('questionnaire') or None
    rating_overall = data.get('rating_overall')

    # 若未提供整体评分且有各维度score字段，则按各维度score简单平均一个整体分
    if rating_overall is None and isinstance(rating_detail, dict):
        try:
            scores = []
            for dim in rating_detail.values():
                if isinstance(dim, dict) and 'score' in dim and dim['score'] is not None:
                    scores.append(float(dim['score']))
            if scores:
                rating_overall = round(sum(scores) / len(scores), 2)
        except Exception:
            rating_overall = None

    submission = TaskSubmission(
        task_id=task_id,
        task_acceptance_id=task_acceptance_id,
        user_id=user_id,
        audio_url=audio_url,
        video_url=video_url,
        file_size=data.get('file_size'),
        duration=data.get('duration'),
        original_filename=data.get('original_filename'),
        image_urls=image_urls or None,
        video_urls=video_urls or None,
        user_comment=user_comment,
        rating_overall=rating_overall,
        rating_detail=rating_detail,
        status=0  # 待审核
    )
    db.session.add(submission)
    db.session.flush()  # 取得 submission.id 以便通知

    # 调用阿里云百炼：qwen-vl-plus 解析图/视频（材料一），qwen-plus 生成材料二与结构化评分
    try:
        from app.services.ai_client import analyze_materials
        ai_result = analyze_materials(
            image_urls=image_urls if isinstance(image_urls, list) else [],
            video_urls=video_urls if isinstance(video_urls, list) else [],
            user_comment=user_comment,
            rating_detail=rating_detail,
        )
        if ai_result.get("error"):
            submission.ai_analysis_summary = "(AI 分析异常: %s)" % (ai_result["error"],)
        else:
            submission.ai_analysis_summary = ai_result.get("material_2_summary") or ""
            structured = ai_result.get("material_2_structured") or {}
            submission.ai_analysis_detail = {
                "material_1": ai_result.get("material_1"),
                "material_2_structured": structured,
            }
            if ai_result.get("ai_score") is not None:
                submission.ai_score = ai_result["ai_score"]

            # 基于 AI 结构化结果与用户评分，计算本次任务质量分并记录质量明细
            try:
                dims = structured.get("dimensions") if isinstance(structured, dict) else None
                per_dim_detail = {}
                compared_dims = []
                ok_count = 0
                total_compared = 0

                allowed_delta_default = 1.0  # 默认允许 1 星差异
                allowed_delta_by_dim = {
                    "dish": 1.0,
                    "service": 1.5,      # 服务体验主观性更强，略放宽
                    "hygiene": 1.0,
                    "environment": 1.5,
                    "value": 1.0,
                    "safety": 0.5,       # 安全相关更严格
                }

                if isinstance(dims, dict) and isinstance(rating_detail, dict):
                    for dim_key, ai_dim in dims.items():
                        if not isinstance(ai_dim, dict):
                            continue
                        has_evidence = ai_dim.get("has_evidence")
                        if has_evidence is False:
                            per_dim_detail[dim_key] = {
                                "skip_reason": "no_evidence_in_material",
                                "has_evidence": False,
                            }
                            continue
                        user_dim = rating_detail.get(dim_key) or {}
                        user_score = user_dim.get("score")
                        ai_dim_score = ai_dim.get("score")
                        try:
                            user_score_f = float(user_score)
                            ai_score_f = float(ai_dim_score)
                        except (TypeError, ValueError):
                            continue

                        delta = abs(user_score_f - ai_score_f)
                        allowed_delta = allowed_delta_by_dim.get(dim_key, allowed_delta_default)
                        within = delta <= allowed_delta

                        compared_dims.append(dim_key)
                        total_compared += 1
                        if within:
                            ok_count += 1

                        per_dim_detail[dim_key] = {
                            "user_score": user_score_f,
                            "ai_score": ai_score_f,
                            "diff": delta,
                            "allowed_delta": allowed_delta,
                            "within_delta": within,
                            "has_evidence": has_evidence if has_evidence is not None else True,
                        }

                consistency_score = None
                if total_compared > 0:
                    consistency_score = round(ok_count * 100.0 / total_compared, 2)

                img_count = len(image_urls) if isinstance(image_urls, list) else 0
                vid_count = len(video_urls) if isinstance(video_urls, list) else 0
                media_cnt = img_count + vid_count
                if media_cnt <= 0:
                    material_sufficiency = 0.0
                elif media_cnt == 1:
                    material_sufficiency = 0.7
                else:
                    material_sufficiency = 1.0

                if consistency_score is None:
                    quality_score = round(material_sufficiency * 100.0, 2)
                else:
                    quality_score = round(0.7 * consistency_score + 0.3 * material_sufficiency * 100.0, 2)

                submission.task_quality_score = quality_score
                submission.task_quality_detail = {
                    "dimensions_compared": compared_dims,
                    "per_dimension": per_dim_detail,
                    "consistency_score": consistency_score,
                    "material_sufficiency": material_sufficiency,
                    "image_count": img_count,
                    "video_count": vid_count,
                }

                # 写入用户任务质量日志，并根据最近任务质量自动调整用户评级（方案B）
                quality_level = "medium"
                if quality_score >= 85:
                    quality_level = "high"
                elif quality_score < 60:
                    quality_level = "low"

                quality_log = UserTaskQualityLog(
                    user_id=user_id,
                    task_submission_id=submission.id,
                    task_quality_score=quality_score,
                    quality_level=quality_level,
                )
                db.session.add(quality_log)

                # 计算最近 N 次任务质量，用于自动调整用户星级
                N = 10
                logs = (
                    UserTaskQualityLog.query
                    .filter_by(user_id=user_id)
                    .order_by(UserTaskQualityLog.created_at.desc())
                    .limit(N)
                    .all()
                )
                if logs:
                    from decimal import Decimal
                    scores = [float(l.task_quality_score or 0) for l in logs]
                    avg_score = sum(scores) / len(scores)
                    low_count = sum(1 for s in scores if s < 60.0)

                    user = User.query.filter_by(id=user_id, deleted_at=None).first()
                    profile = UserProfile.query.filter_by(user_id=user_id).first()
                    if user and user.rating:
                        old_rating = int(user.rating)
                        new_rating = old_rating
                        trend = "stable"

                        if len(logs) >= 5 and avg_score < 60.0 and low_count >= 3 and old_rating > 1:
                            new_rating = old_rating - 1
                            trend = "down"
                        elif len(logs) >= 5 and avg_score >= 85.0 and low_count == 0 and old_rating < 5:
                            new_rating = old_rating + 1
                            trend = "up"

                        if new_rating != old_rating:
                            user.rating = new_rating
                            rh = UserRatingHistory(
                                user_id=user_id,
                                old_rating=old_rating,
                                new_rating=new_rating,
                                change_reason="任务质量自动调整（最近任务平均分=%.2f）" % avg_score,
                                related_task_id=task_id,
                            )
                            db.session.add(rh)
                            if profile:
                                profile.current_rating = new_rating
                                profile.rating_trend = trend
            except Exception as e:
                # 质量分计算异常不影响提交主流程
                submission.task_quality_detail = {
                    "error": f"quality_calc_error: {str(e)}"
                }
    except Exception as e:
        submission.ai_analysis_summary = "(AI 调用异常: %s)" % (str(e),)

    # 暗访新提交不再通知店长；店长在总部审核（需整改/已通过）时收到通知
    # 任务提交成功后生成一张优惠券：关联用户、任务、店铺，金额为任务奖励金额，专属激活码
    if task and (task.reward_amount is None or float(task.reward_amount or 0) > 0):
        import uuid
        code = (uuid.uuid4().hex + uuid.uuid4().hex[:8]).upper()[:16]
        while Coupon.query.filter_by(code=code).first():
            code = (uuid.uuid4().hex + uuid.uuid4().hex[:8]).upper()[:16]
        now = datetime.utcnow()
        valid_until = now + timedelta(days=90)
        coupon = Coupon(
            user_id=user_id,
            code=code,
            type=Coupon.TYPE_CASH,
            amount=task.reward_amount or 0,
            min_order_amount=0,
            valid_from=now,
            valid_until=valid_until,
            status=Coupon.STATUS_UNUSED,
            source=Coupon.SOURCE_TASK,
            related_task_id=task_id,
        )
        db.session.add(coupon)

    # 提交成功后尝试根据接单与审核情况自动更新任务状态（是否已完成）
    _recalc_task_status(task_id)
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '提交成功，等待AI分析',
        'data': {
            'id': submission.id,
            'task_id': submission.task_id,
            'status': submission.status
        }
    }), 200


def _submission_stage(submission):
    """
    根据提交记录及其审核、申诉状态计算阶段码与阶段名。
    阶段：1=已接单未提交, 2=待审核, 3=需整改, 4=整改待确认, 5=申诉中, 6=已结束
    """
    if not submission:
        return 1, '已接单'
    reviews = TaskReview.query.filter_by(task_submission_id=submission.id, deleted_at=None).order_by(TaskReview.created_at.asc()).all()
    appeal = Appeal.query.filter_by(task_submission_id=submission.id, deleted_at=None).first()

    if appeal and appeal.status in (0, 1):
        return 5, '申诉中'
    if submission.status == 2:
        return 6, '已结束'
    if submission.status == 1:
        return 6, '已结束'

    hq_reviews = [r for r in reviews if r.type == 2]
    manager_reviews = [r for r in reviews if r.type == 3]
    need_modify = any(r.review_status == 2 for r in hq_reviews)
    if need_modify:
        if manager_reviews:
            return 4, '整改待确认'
        return 3, '需整改'
    return 2, '待审核'


def _recalc_task_status(task_id: int) -> None:
    """
    根据接单与提交审核情况，自动更新任务状态为“已完成”：
    - 有最大接单人数：当接单数达到上限，且所有接单都有已审核的最新提交；
    - 或已停止接单：只要所有接单都有已审核的最新提交。
    任务已取消时不会被重新标记为已完成。
    """
    task = Task.query.filter_by(id=task_id, deleted_at=None).first()
    if not task or task.status == 3:
        return

    acceptances = TaskAcceptance.query.filter_by(task_id=task_id, deleted_at=None).all()
    if not acceptances:
        return

    # 找每个接单的最新一条未删除提交
    latest_submissions = []
    for acc in acceptances:
        sub = (
            TaskSubmission.query
            .filter_by(task_acceptance_id=acc.id, deleted_at=None)
            .order_by(TaskSubmission.created_at.desc())
            .first()
        )
        latest_submissions.append(sub)

    # 所有接单都必须有提交且已审核（status=1）
    if not all(sub and sub.status == 1 for sub in latest_submissions):
        return

    # 若配置了最大接单人数且尚未满员、且未停止接单，则暂不标记为已完成
    max_acc = task.max_acceptances or 0
    acc_count = len(acceptances)
    if max_acc > 0 and acc_count < max_acc and not task.accepting_stopped:
        return

    # 满足任一条件时任务视为已完成：
    # - 已停止接单，且所有接单提交均审核完成
    # - 或达到最大接单人数，且所有接单提交均审核完成
    if task.accepting_stopped or (max_acc > 0 and acc_count >= max_acc):
        task.status = 2  # 已完成


@task_bp.route('/my-tasks', methods=['GET'])
def get_user_tasks():
    """
    获取用户的任务列表接口
    功能：获取用户接单的任务列表或发布的任务列表；type=accepted 时每条带阶段、task_acceptance_id、submission_id、submission_status，便于前端「去提交」「查看详情」跳转
    参数：URL参数 user_id, type: "accepted"（我接的）或 "published"（我发布的）
    """
    user_id = request.args.get('user_id', type=int)
    task_type = request.args.get('type', 'accepted')

    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400

    if task_type == 'accepted':
        acceptances = TaskAcceptance.query.filter_by(user_id=user_id, deleted_at=None)\
            .order_by(TaskAcceptance.created_at.desc()).all()
        data = []
        for acc in acceptances:
            t = acc.task
            if not t or t.deleted_at:
                continue
            sub = TaskSubmission.query.filter_by(task_acceptance_id=acc.id, deleted_at=None).first()
            stage_code, stage_name = _submission_stage(sub)
            data.append({
                'id': t.id,
                'title': t.title,
                'status': t.status,
                'reward_amount': float(t.reward_amount) if t.reward_amount else 0,
                'created_at': t.created_at.isoformat() if t.created_at else None,
                'stage': stage_code,
                'stage_name': stage_name,
                'task_acceptance_id': acc.id,
                'submission_id': sub.id if sub else None,
                'submission_status': sub.status if sub else None,
            })
    else:
        tasks = Task.query.filter_by(headquarters_id=user_id, deleted_at=None)\
            .order_by(Task.created_at.desc()).all()
        data = [{
            'id': t.id,
            'title': t.title,
            'status': t.status,
            'reward_amount': float(t.reward_amount) if t.reward_amount else 0,
            'created_at': t.created_at.isoformat() if t.created_at else None
        } for t in tasks]

    return jsonify({'code': 200, 'message': '获取成功', 'data': data}), 200

