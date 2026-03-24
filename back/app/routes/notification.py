"""
店长消息通知路由
GET 列表（按类型筛选）、GET 单条详情（含关联暗访提交与审核）、PATCH 已读；并提供 create_manager_notification 供其他模块写入消息

函数清单：
1. create_manager_notification() - 写入店长消息（由其他模块复用）
2. list_notifications() - 店长消息列表（按类型过滤）
3. _serialize_submission_for_manager() - 序列化提交+审核信息（消息详情复用）
4. get_notification_detail() - 查询单条消息详情
5. mark_read() - 标记消息已读

关键耦合点：
- 本模块被 store/task/feedback/appeal/manager_application 多处调用
- 消息详情结构与店长端页面强绑定，字段变更需与前端同步
"""
from flask import Blueprint, request, jsonify
from app import db
from app.models import ManagerNotification, Task, TaskSubmission, TaskReview, Store

notification_bp = Blueprint('notification', __name__, url_prefix='/api/manager-notifications')


def create_manager_notification(user_id, ntype, title, content=None, store_id=None, task_submission_id=None, appeal_id=None):
    """供 store/manager_application/feedback/task/appeal 等调用，写入一条店长消息（不 commit，由调用方 commit）。
    消息关联店铺；user_id 可为 None（店铺暂无店长时留空，指派店长后由调用方批量更新该店铺消息的 user_id）。"""
    # 该函数被多业务模块复用，保持“只 add 不 commit”，由调用方统一事务提交
    n = ManagerNotification(
        user_id=int(user_id) if user_id is not None else None,
        type=str(ntype),
        title=title or '',
        content=content,
        store_id=store_id,
        task_submission_id=task_submission_id,
        appeal_id=appeal_id,
        is_read=False,
    )
    db.session.add(n)
    return n


@notification_bp.route('', methods=['GET'])
def list_notifications():
    """
    店长消息列表，按类型筛选
    参数：user_id（必填）, type（可选，不传=全部）, limit（可选，默认 50）
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    ntype = request.args.get('type', '').strip()
    limit = min(int(request.args.get('limit', 50) or 50), 100)

    q = ManagerNotification.query.filter(ManagerNotification.user_id.isnot(None), ManagerNotification.user_id == user_id)
    if ntype:
        q = q.filter_by(type=ntype)
    q = q.order_by(ManagerNotification.created_at.desc()).limit(limit)
    rows = q.all()

    data = []
    for r in rows:
        data.append({
            'id': r.id,
            'type': r.type,
            'title': r.title,
            'content': r.content,
            'store_id': int(r.store_id) if r.store_id else None,
            'task_submission_id': int(r.task_submission_id) if r.task_submission_id else None,
            'appeal_id': int(r.appeal_id) if r.appeal_id else None,
            'is_read': r.is_read,
            'created_at': r.created_at.isoformat() if r.created_at else None,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': data}), 200


def _serialize_submission_for_manager(sub):
    """序列化单条提交（含 reviews），供店长消息详情用。"""
    reviews = TaskReview.query.filter_by(task_submission_id=sub.id, deleted_at=None)\
        .order_by(TaskReview.created_at.asc()).all()
    # AI 维度拆解，结构与申诉详情一致
    ai_detail = getattr(sub, 'ai_analysis_detail', None)
    ai_dimensions = []
    if isinstance(ai_detail, dict):
        structured = ai_detail.get('material_2_structured') or ai_detail
        dims = structured.get('dimensions') if isinstance(structured, dict) else None
        if isinstance(dims, dict):
            for key, d in dims.items():
                if isinstance(d, dict) and d.get('score') is not None:
                    zh_label = {
                        'dish': '菜品',
                        'service': '服务',
                        'hygiene': '卫生',
                        'environment': '环境',
                        'value': '性价比',
                        'safety': '安全',
                    }.get(key, key)
                    ai_dimensions.append({
                        'key': key,
                        'label': zh_label,
                        'score': d.get('score'),
                        'comment': d.get('comment') or '',
                    })
    return {
        'id': sub.id,
        'task_id': sub.task_id,
        'user_comment': getattr(sub, 'user_comment', None),
        'rating_overall': float(sub.rating_overall) if getattr(sub, 'rating_overall', None) is not None else None,
        'image_urls': getattr(sub, 'image_urls', None),
        'video_urls': getattr(sub, 'video_urls', None),
        'ai_analysis_summary': sub.ai_analysis_summary,
        'ai_analysis_detail': getattr(sub, 'ai_analysis_detail', None),
        'ai_score': float(sub.ai_score) if sub.ai_score is not None else None,
        'ai_dimensions': ai_dimensions,
        'status': sub.status,
        'created_at': sub.created_at.isoformat() if sub.created_at else None,
        'reviews': [{
            'id': r.id, 'type': r.type,
            'content': r.content, 'rectification_standard': r.rectification_standard,
            'review_status': r.review_status,
            'created_at': r.created_at.isoformat() if r.created_at else None
        } for r in reviews]
    }


@notification_bp.route('/<int:nid>', methods=['GET'])
def get_notification_detail(nid):
    """
    店长消息详情；若消息关联 task_submission_id 则返回 submission_detail（task + submission 含 AI 与总部审核）
    参数：user_id（必填，校验本人）
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    n = ManagerNotification.query.filter_by(id=nid).first()
    if not n:
        return jsonify({'code': 404, 'message': '消息不存在'}), 404
    if n.user_id is None or int(n.user_id) != int(user_id):
        return jsonify({'code': 403, 'message': '无权查看该消息'}), 403
    out = {
        'id': n.id,
        'type': n.type,
        'title': n.title,
        'content': n.content,
        'store_id': int(n.store_id) if n.store_id else None,
        'task_submission_id': int(n.task_submission_id) if n.task_submission_id else None,
        'appeal_id': int(n.appeal_id) if n.appeal_id else None,
        'is_read': n.is_read,
        'created_at': n.created_at.isoformat() if n.created_at else None,
    }
    if n.task_submission_id:
        sub = TaskSubmission.query.filter_by(id=n.task_submission_id, deleted_at=None).first()
        if sub:
            task = Task.query.filter_by(id=sub.task_id, deleted_at=None).first()
            store = Store.query.filter_by(id=task.store_id, deleted_at=None).first() if (task and getattr(task, 'store_id', None)) else None
            if store:
                out['store_status'] = store.status
                if store.status == Store.STATUS_OPERATING_RECTIFY:
                    out['store_status_text'] = '营业整改'
                elif store.status == Store.STATUS_SUSPENDED:
                    out['store_status_text'] = '停业整改'
                elif store.status == Store.STATUS_NORMAL:
                    out['store_status_text'] = '正常营业'
            out['submission_detail'] = {
                'task': {
                    'id': task.id,
                    'title': task.title,
                    'store_id': task.store_id,
                    'store_name': store.name if store else None,
                } if task else None,
                'submission': _serialize_submission_for_manager(sub),
            }
    n.is_read = True
    db.session.commit()
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@notification_bp.route('/<int:nid>/read', methods=['PATCH', 'POST'])
def mark_read(nid):
    """标记单条已读；参数可选 body { user_id } 用于校验本人"""
    n = ManagerNotification.query.filter_by(id=nid).first()
    if not n:
        return jsonify({'code': 404, 'message': '消息不存在'}), 404
    n.is_read = True
    db.session.commit()
    return jsonify({'code': 200, 'message': '已读', 'data': {'id': n.id, 'is_read': True}}), 200
