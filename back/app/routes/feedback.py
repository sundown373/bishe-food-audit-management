"""
反馈相关路由
处理自发反馈、审核等API接口

函数清单：
1. create_feedback() - 创建自发反馈（用户）
2. get_feedback_list() - 获取反馈列表
3. get_recent_feedbacks_for_manager() - 店长首页最近点评
4. get_recent_feedbacks_for_user() - 用户首页最近点评
5. get_feedback_detail() - 获取反馈详情
6. create_task_review() - 创建任务审核记录（总部/店长/第三方）
7. list_pending_rectification_confirm() - 待整改确认列表
8. confirm_rectification() - 店长整改确认
9. _apply_user_rating_from_quality_logs() - 按质量日志回算用户评级

执行流程：
客户端请求 → 路由函数接收参数 → 参数验证 → 调用services层业务逻辑 → 返回JSON响应

关键耦合点：
- 反馈审核会回写任务状态与用户质量分，和 task/stats 模块存在联动
- 反馈媒体与评分字段会被总部、店长、统计页多端复用
"""

from flask import Blueprint, request, jsonify
from app import db
from app.models import (
    Feedback, TaskReview, TaskSubmission, Store, Task,
    UserTaskQualityLog, User, UserProfile, UserRatingHistory,
)
from app.routes.notification import create_manager_notification
from app.routes.task import _recalc_task_status

# 创建蓝图，url_prefix='/api/feedbacks'
feedback_bp = Blueprint('feedback', __name__, url_prefix='/api/feedbacks')


@feedback_bp.route('', methods=['POST'])
def create_feedback():
    """
    创建自发反馈接口
    功能：用户对店铺进行自发点评（非任务性质）
    调用情况：用户在店铺详情页提交反馈时调用
    参数：{
        "store_id": 1,
        "user_id": 2,
        "content": "点评内容",
        "product_name": "菜品名称",  # 可选
        "image_urls": ["https://..."],  # 可选，JSON数组
        "video_url": "https://...",  # 可选
        "rating": 4  # 1-5星
    }
    返回：创建的反馈信息
    """
    data = request.get_json() or {}
    store_id = data.get('store_id')
    user_id = data.get('user_id')
    if not store_id or not user_id:
        return jsonify({'code': 400, 'message': 'store_id、user_id 不能为空'}), 400
    content = (data.get('content') or '').strip()
    rating = data.get('rating')
    if not content:
        return jsonify({'code': 400, 'message': '点评内容不能为空'}), 400
    try:
        rating = int(rating) if rating is not None else None
    except (TypeError, ValueError):
        rating = None
    if rating is None or rating < 1 or rating > 5:
        return jsonify({'code': 400, 'message': '请选择 1～5 星评分'}), 400

    # TODO: 调用services层：feedback_service.create_feedback(data)
    # 临时实现：直接操作数据库
    new_feedback = Feedback(
        store_id=data.get('store_id'),
        user_id=data.get('user_id'),
        content=content,
        product_name=data.get('product_name'),
        image_urls=data.get('image_urls') if isinstance(data.get('image_urls'), list) else None,
        video_url=data.get('video_url') or None,
        rating=rating,
    )
    
    db.session.add(new_feedback)
    store = Store.query.filter_by(id=new_feedback.store_id, deleted_at=None).first()
    if store:
        create_manager_notification(
            store.manager_id, 'feedback',
            '您管理的店铺收到新点评',
            '店铺「%s」收到一条新的顾客点评，请及时查看。' % (store.name or ''),
            store_id=store.id
        )
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '反馈提交成功',
        'data': {
            'id': new_feedback.id,
            'store_id': new_feedback.store_id,
            'rating': new_feedback.rating
        }
    }), 200


@feedback_bp.route('', methods=['GET'])
def get_feedback_list():
    """
    获取反馈列表接口
    功能：根据店铺ID获取反馈列表
    调用情况：查看店铺反馈时调用
    参数：URL参数
        - store_id: 店铺ID（必须）
        - rating: 评分筛选（可选）
    """
    store_id = request.args.get('store_id', type=int)
    rating = request.args.get('rating', type=int)
    
    if not store_id:
        return jsonify({'code': 400, 'message': '店铺ID不能为空'}), 400
    
    # TODO: 调用services层：feedback_service.get_feedback_list(store_id, rating)
    # 临时实现：直接操作数据库
    query = Feedback.query.filter_by(store_id=store_id, deleted_at=None)
    
    if rating:
        query = query.filter_by(rating=rating)
    
    feedbacks = query.order_by(Feedback.created_at.desc()).limit(50).all()
    user_ids = list({f.user_id for f in feedbacks if f.user_id})
    users = User.query.filter(User.id.in_(user_ids), User.deleted_at.is_(None)).all() if user_ids else []
    user_map = {u.id: u for u in users}
    
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': [{
            'id': f.id,
            'user_id': f.user_id,
            'user_nickname': (user_map.get(f.user_id).nickname if user_map.get(f.user_id) else None),
            'user_avatar_url': (user_map.get(f.user_id).avatar_url if user_map.get(f.user_id) else None),
            'content': f.content,
            'product_name': f.product_name,
            'rating': f.rating,
            'image_urls': f.image_urls,
            'video_url': f.video_url,
            # 历史数据 created_at 为空时回退 updated_at，保证前端有时间可展示
            'created_at': (f.created_at or f.updated_at).isoformat() if (f.created_at or f.updated_at) else None
        } for f in feedbacks]
    }), 200


@feedback_bp.route('/recent-for-manager', methods=['GET'])
def get_recent_feedbacks_for_manager():
    """
    店长首页：查看名下店铺的最新点评（按时间倒序取前 N 条）
    参数：manager_id（必填）, limit（可选，默认 5）
    """
    manager_id = request.args.get('manager_id', type=int)
    limit = request.args.get('limit', type=int) or 5
    limit = min(max(limit, 1), 20)
    if not manager_id:
        return jsonify({'code': 400, 'message': 'manager_id 不能为空'}), 400

    stores = Store.query.filter_by(manager_id=manager_id, deleted_at=None).all()
    store_ids = [s.id for s in stores]
    if not store_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200

    query = Feedback.query.filter(
        Feedback.store_id.in_(store_ids),
        Feedback.deleted_at.is_(None),
    ).order_by(Feedback.created_at.desc())
    feedbacks = query.limit(limit).all()

    user_ids = list({f.user_id for f in feedbacks if f.user_id})
    users = User.query.filter(User.id.in_(user_ids), User.deleted_at.is_(None)).all() if user_ids else []
    user_map = {u.id: u for u in users}
    s_map = {s.id: s for s in stores}

    out = []
    for f in feedbacks:
        u = user_map.get(f.user_id)
        st = s_map.get(f.store_id)
        out.append({
            'id': f.id,
            'store_id': f.store_id,
            'store_name': st.name if st else None,
            'user_id': f.user_id,
            'user_nickname': u.nickname if u else None,
            'user_avatar_url': u.avatar_url if u else None,
            'content': f.content,
            'rating': f.rating,
            'created_at': (f.created_at or f.updated_at).isoformat() if (f.created_at or f.updated_at) else None,
        })

    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@feedback_bp.route('/recent-for-user', methods=['GET'])
def get_recent_feedbacks_for_user():
    """
    用户首页：查看本人最新点评（按时间倒序取前 N 条）
    参数：user_id（必填）, limit（可选，默认 3）
    """
    user_id = request.args.get('user_id', type=int)
    limit = request.args.get('limit', type=int) or 3
    limit = min(max(limit, 1), 20)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400

    feedbacks = Feedback.query.filter(
        Feedback.user_id == user_id,
        Feedback.deleted_at.is_(None),
    ).order_by(Feedback.created_at.desc()).limit(limit).all()

    store_ids = list({f.store_id for f in feedbacks if f.store_id})
    stores = Store.query.filter(Store.id.in_(store_ids), Store.deleted_at.is_(None)).all() if store_ids else []
    store_map = {s.id: s for s in stores}

    out = []
    for f in feedbacks:
        st = store_map.get(f.store_id)
        out.append({
            'id': f.id,
            'store_id': f.store_id,
            'store_name': st.name if st else None,
            'store_address': st.address if st else None,
            'content': f.content,
            'rating': f.rating,
            'created_at': (f.created_at or f.updated_at).isoformat() if (f.created_at or f.updated_at) else None,
        })

    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@feedback_bp.route('/<int:feedback_id>', methods=['GET'])
def get_feedback_detail(feedback_id: int):
    """
    获取反馈详情接口
    功能：获取单个反馈的详细信息
    调用情况：查看反馈详情时调用
    参数：URL路径中的feedback_id
    返回：反馈详细信息
    """
    # TODO: 调用services层：feedback_service.get_feedback_detail(feedback_id)
    # 临时实现：直接操作数据库
    feedback = Feedback.query.filter_by(id=feedback_id, deleted_at=None).first()
    
    if not feedback:
        return jsonify({'code': 404, 'message': '反馈不存在'}), 404

    user = User.query.filter_by(id=feedback.user_id, deleted_at=None).first() if feedback.user_id else None
    store = Store.query.filter_by(id=feedback.store_id, deleted_at=None).first() if feedback.store_id else None
    
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'id': feedback.id,
            'store_id': feedback.store_id,
            'store_name': store.name if store else None,
            'user_id': feedback.user_id,
            'user_nickname': user.nickname if user else None,
            'user_avatar_url': user.avatar_url if user else None,
            'content': feedback.content,
            'product_name': feedback.product_name,
            'image_urls': feedback.image_urls,
            'video_url': feedback.video_url,
            'rating': feedback.rating,
            'created_at': feedback.created_at.isoformat() if feedback.created_at else None
        }
    }), 200


@feedback_bp.route('/reviews', methods=['POST'])
def create_task_review():
    """
    创建任务审核记录接口
    功能：总部审核、店长整改、第三方裁决时创建审核记录
    总部审核(type=2)时可传 store_rectification_type 表示对店铺状态：none=无需整改, operating_rectify=营业整改, closed_rectify=停业整改；可选 score 为对用户暗访效果星评(1-5)，参与用户星级计算。
    参数：{
        "task_submission_id": 1,
        "type": 2,
        "reviewer_id": 1,
        "content": "发给店铺的消息（可选）",
        "store_rectification_type": "none" | "operating_rectify" | "closed_rectify",  # 总部审核时必选其一
        "rectification_standard": "整改标准",
        "review_status": 1,
        "score": 4  # 可选，对用户暗访效果 1-5 星
    }
    """
    data = request.get_json() or {}
    review_status = data.get('review_status', 0)
    store_rectification_type = (data.get('store_rectification_type') or '').strip().lower()

    # 总部审核时：用 store_rectification_type 决定 review_status 与店铺状态
    if data.get('type') == TaskReview.TYPE_HEADQUARTERS and store_rectification_type:
        if store_rectification_type == 'none':
            review_status = TaskReview.STATUS_APPROVED  # 1 已通过
        elif store_rectification_type in ('operating_rectify', 'closed_rectify'):
            review_status = TaskReview.STATUS_NEED_MODIFY  # 2 需修改

    new_review = TaskReview(
        task_submission_id=data.get('task_submission_id'),
        type=data.get('type'),
        reviewer_id=data.get('reviewer_id'),
        content=data.get('content'),
        rectification_standard=data.get('rectification_standard'),
        before_photo_urls=data.get('before_photo_urls'),
        after_photo_urls=data.get('after_photo_urls'),
        review_status=review_status,
        score=float(data['score']) if data.get('score') is not None else None
    )
    db.session.add(new_review)

    sub = TaskSubmission.query.get(new_review.task_submission_id) if new_review.task_submission_id else None
    # 店长整改：由系统根据总部下达整改时间与当前提交时间，自动计算是否在72小时内完成
    if new_review.type == TaskReview.TYPE_MANAGER_RECTIFICATION and sub:
        from datetime import timedelta
        hq_review = TaskReview.query.filter_by(
            task_submission_id=sub.id,
            type=TaskReview.TYPE_HEADQUARTERS,
            review_status=TaskReview.STATUS_NEED_MODIFY,
            deleted_at=None,
        ).order_by(TaskReview.created_at.desc()).first()
        if hq_review and new_review.created_at and hq_review.created_at:
            delta = new_review.created_at - hq_review.created_at
            new_review.is_within_72h = delta <= timedelta(hours=72)
    if new_review.type == TaskReview.TYPE_HEADQUARTERS and sub:
        sub.status = 1  # 已审核
        task = Task.query.get(sub.task_id) if sub.task_id else None
        store = Store.query.filter_by(id=task.store_id, deleted_at=None).first() if task and task.store_id else None
        if store and store_rectification_type:
            if store_rectification_type == 'none':
                store.status = Store.STATUS_NORMAL  # 1
            elif store_rectification_type == 'operating_rectify':
                store.status = Store.STATUS_OPERATING_RECTIFY  # 3
            elif store_rectification_type == 'closed_rectify':
                store.status = Store.STATUS_SUSPENDED  # 2
        if store:
            if review_status == TaskReview.STATUS_NEED_MODIFY:
                create_manager_notification(
                    store.manager_id, 'rectify',
                    '暗访审核整改/申诉',
                    '店铺「%s」的暗访提交已被标记为需整改，请及时处理或发起申诉。' % (store.name or ''),
                    store_id=store.id, task_submission_id=sub.id
                )
            elif review_status == TaskReview.STATUS_APPROVED:
                create_manager_notification(
                    store.manager_id, 'pass',
                    '暗访审核已通过',
                    '店铺「%s」的暗访提交已通过审核。' % (store.name or ''),
                    store_id=store.id, task_submission_id=sub.id
                )

        # 可选：对用户暗访效果星评(1-5)，写入 TaskReview.score，并同步到 UserTaskQualityLog 参与自动星级
        score_val = data.get('score')
        if score_val is not None:
            try:
                star = int(score_val)
                if 1 <= star <= 5:
                    new_review.score = float(star)
                    quality_score_100 = (star - 1) * 25.0  # 1->0, 5->100
                    qlog = UserTaskQualityLog.query.filter_by(task_submission_id=sub.id).first()
                    if qlog:
                        qlog.task_quality_score = quality_score_100
                    else:
                        qlog = UserTaskQualityLog(
                            user_id=sub.user_id,
                            task_submission_id=sub.id,
                            task_quality_score=quality_score_100,
                            quality_level='manual_review',
                        )
                        db.session.add(qlog)
                    # 触发一次自动星级重算（与 task 提交时逻辑一致）
                    _apply_user_rating_from_quality_logs(sub.user_id, sub.task_id)
            except (TypeError, ValueError):
                pass

    # 总部审核后尝试自动更新任务状态为已完成（若条件满足）
    if sub and sub.task_id:
        _recalc_task_status(sub.task_id)
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '审核记录创建成功',
        'data': {'id': new_review.id, 'type': new_review.type, 'review_status': new_review.review_status}
    }), 200


@feedback_bp.route('/pending-rectification-confirm', methods=['GET'])
def list_pending_rectification_confirm():
    """
    总部：待确认的店长整改列表（该总部下店铺中，店长已提交整改(type=3, review_status=0)且对应提交曾被打为需整改的）
    参数：headquarters_id 必填
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    if not headquarters_id:
        return jsonify({'code': 400, 'message': 'headquarters_id 必填'}), 400
    stores = Store.query.filter_by(headquarters_id=headquarters_id, deleted_at=None).all()
    store_ids = [s.id for s in stores]
    if not store_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200
    tasks = Task.query.filter(Task.store_id.in_(store_ids), Task.deleted_at.is_(None)).all()
    task_ids = [t.id for t in tasks]
    if not task_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200
    submissions = TaskSubmission.query.filter(TaskSubmission.task_id.in_(task_ids), TaskSubmission.deleted_at.is_(None)).all()
    sub_ids = [s.id for s in submissions]
    if not sub_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200
    manager_reviews = (
        TaskReview.query
        .filter(
            TaskReview.task_submission_id.in_(sub_ids),
            TaskReview.type == TaskReview.TYPE_MANAGER_RECTIFICATION,
            TaskReview.review_status == TaskReview.STATUS_PENDING,
            TaskReview.deleted_at.is_(None)
        )
        .order_by(TaskReview.created_at.desc())
        .limit(100)
        .all()
    )
    out = []
    for r in manager_reviews:
        has_hq_need_modify = (
            TaskReview.query
            .filter_by(
                task_submission_id=r.task_submission_id,
                type=TaskReview.TYPE_HEADQUARTERS,
                review_status=TaskReview.STATUS_NEED_MODIFY,
                deleted_at=None
            )
            .filter(TaskReview.cancelled_at.is_(None))
            .first()
        )
        if not has_hq_need_modify:
            continue
        sub = TaskSubmission.query.get(r.task_submission_id)
        task = Task.query.get(sub.task_id) if sub else None
        store = Store.query.get(task.store_id) if task and task.store_id else None
        out.append({
            'review_id': r.id,
            'task_submission_id': r.task_submission_id,
            'task_id': task.id if task else None,
            'store_id': store.id if store else None,
            'store_name': store.name if store else None,
            'content': r.content,
            'after_photo_urls': getattr(r, 'after_photo_urls', None),
            'is_within_72h': r.is_within_72h,
            'created_at': r.created_at.isoformat() if r.created_at else None,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@feedback_bp.route('/rectification-confirm', methods=['POST'])
def confirm_rectification():
    """
    总部确认店长整改
    参数：{ "review_id": 店长整改记录ID(type=3), "action": "approve"|"reject", "reviewer_id": 总部用户ID }
    通过：该条 review_status=1，店铺状态恢复为正常；驳回：review_status=3，可通知店长重新提交
    """
    data = request.get_json() or {}
    review_id = data.get('review_id', type=int)
    action = (data.get('action') or '').strip().lower()
    reviewer_id = data.get('reviewer_id', type=int)
    if not review_id or action not in ('approve', 'reject') or not reviewer_id:
        return jsonify({'code': 400, 'message': 'review_id、action(approve/reject)、reviewer_id 必填'}), 400
    review = TaskReview.query.filter_by(id=review_id, deleted_at=None).first()
    if not review:
        return jsonify({'code': 404, 'message': '审核记录不存在'}), 404
    if review.type != TaskReview.TYPE_MANAGER_RECTIFICATION:
        return jsonify({'code': 400, 'message': '仅可确认店长整改(type=3)记录'}), 400
    sub = TaskSubmission.query.filter_by(id=review.task_submission_id, deleted_at=None).first()
    if not sub:
        return jsonify({'code': 404, 'message': '关联提交不存在'}), 404
    task = Task.query.filter_by(id=sub.task_id, deleted_at=None).first()
    store = Store.query.filter_by(id=task.store_id, deleted_at=None).first() if task and task.store_id else None
    if not store:
        return jsonify({'code': 404, 'message': '关联店铺不存在'}), 404
    if int(store.headquarters_id) != int(reviewer_id):
        return jsonify({'code': 403, 'message': '仅该店铺所属总部可确认'}), 403
    if action == 'approve':
        review.review_status = TaskReview.STATUS_APPROVED
        store.status = Store.STATUS_NORMAL
        if store.manager_id:
            create_manager_notification(
                store.manager_id, 'pass',
                '整改已通过',
                '店铺「%s」的整改已通过总部确认，店铺状态已恢复。' % (store.name or ''),
                store_id=store.id, task_submission_id=sub.id
            )
    else:
        review.review_status = TaskReview.STATUS_REJECTED
        if store.manager_id:
            create_manager_notification(
                store.manager_id, 'rectify',
                '整改未通过',
                '店铺「%s」的整改未通过，请重新提交整改材料。' % (store.name or ''),
                store_id=store.id, task_submission_id=sub.id
            )
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '已通过' if action == 'approve' else '已驳回',
        'data': {'review_id': review.id, 'review_status': review.review_status, 'store_status': store.status}
    }), 200


def _apply_user_rating_from_quality_logs(user_id, related_task_id=None):
    """根据最近 N 次任务质量分重算用户星级（与 task 提交后逻辑一致）。"""
    N = 10
    logs = (
        UserTaskQualityLog.query.filter_by(user_id=user_id)
        .order_by(UserTaskQualityLog.created_at.desc())
        .limit(N)
        .all()
    )
    if not logs:
        return
    scores = [float(l.task_quality_score or 0) for l in logs]
    avg_score = sum(scores) / len(scores)
    low_count = sum(1 for s in scores if s < 60.0)
    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    profile = UserProfile.query.filter_by(user_id=user_id).first()
    if not user or user.rating is None:
        return
    old_rating = int(user.rating)
    new_rating = old_rating
    trend = 'stable'
    if len(logs) >= 5 and avg_score < 60.0 and low_count >= 3 and old_rating > 1:
        new_rating = old_rating - 1
        trend = 'down'
    elif len(logs) >= 5 and avg_score >= 85.0 and low_count == 0 and old_rating < 5:
        new_rating = old_rating + 1
        trend = 'up'
    if new_rating != old_rating:
        user.rating = new_rating
        rh = UserRatingHistory(
            user_id=user_id,
            old_rating=old_rating,
            new_rating=new_rating,
            change_reason='总部审核暗访效果评分参与自动调星（近期质量均分=%.2f）' % avg_score,
            related_task_id=related_task_id,
        )
        db.session.add(rh)
        if profile:
            profile.current_rating = new_rating
            profile.rating_trend = trend

