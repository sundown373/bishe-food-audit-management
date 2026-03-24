"""
店长申请相关路由
功能：用户申请成为总部店长、总部审批；审批通过后总部可将麾下店铺指派给该店长

店长与总部的绑定关系：在数据库表 manager_applications 中体现。
- user_id：申请人（店长）ID
- headquarters_id：申请加入的总部 ID
- status：0=待审批，1=已通过，2=已拒绝
当 status=1 时，表示该 user_id 已与该 headquarters_id 绑定，总部可将麾下店铺（stores 表）
的 manager_id 设为该 user_id 完成指派。没有单独的「店长-总部」表，绑定即「已通过的申请」。

函数清单：
1. list_applications() - 总部查看申请列表
2. list_approved_managers() - 总部查询已通过申请的店长（支持筛选）
3. list_my_headquarters() - 当前用户已绑定总部列表
4. revoke_manager() - 总部撤销店长资格
5. quit_headquarters() - 店长/第三方主动退出总部
6. create_application() - 用户提交店长申请
7. review_application() - 总部审批申请（通过/拒绝）

关键耦合点：
- 审批通过后会联动用户角色、店铺 manager_id 与消息通知
- 撤销/指派逻辑与店长消息中心强绑定，需与 notification 模块保持一致
"""

from flask import Blueprint, request, jsonify
from app import db
from app.models import ManagerApplication, User, Store

manager_app_bp = Blueprint('manager_application', __name__, url_prefix='/api/manager-applications')


@manager_app_bp.route('', methods=['GET'])
def list_applications():
    """
    总部查看申请列表
    参数：headquarters_id（必填）, status（可选 0=待审批 1=已通过 2=已拒绝）
    申请人既可以是店长(role_type=3)，也可以是第三方(role_type=4)
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    status = request.args.get('status', type=int)
    if not headquarters_id:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    query = ManagerApplication.query.filter_by(
        headquarters_id=headquarters_id,
        deleted_at=None
    )
    if status is not None:
        query = query.filter_by(status=status)
    applications = query.order_by(ManagerApplication.created_at.desc()).limit(100).all()

    out = []
    for a in applications:
        applicant = User.query.get(a.user_id) if a.user_id else None
        out.append({
            'id': a.id,
            'user_id': a.user_id,
            'headquarters_id': a.headquarters_id,
            'status': a.status,
            'remark': a.remark,
            'review_remark': a.review_remark,
            'reviewer_id': a.reviewer_id,
            'reviewed_at': a.reviewed_at.isoformat() if a.reviewed_at else None,
            'created_at': a.created_at.isoformat() if a.created_at else None,
            'applicant_nickname': applicant.nickname if applicant else None,
            'applicant_phone': applicant.phone if applicant else None,
            'applicant_role_type': applicant.role_type if applicant else None,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@manager_app_bp.route('/approved', methods=['GET'])
def list_approved_managers():
    """
    总部获取已通过申请的店长列表（店长管理页：筛选、搜索、指派店铺时选择）
    参数：headquarters_id（必填）, assigned（可选 0=未分配 1=已分配 不传=全部）,
          keyword（可选，昵称/手机号模糊）, region（可选，负责店铺地址包含该关键词）
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    assigned = request.args.get('assigned', type=int)  # 0 / 1 / None
    keyword = (request.args.get('keyword') or '').strip()
    region = (request.args.get('region') or '').strip()
    if not headquarters_id:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400

    applications = ManagerApplication.query.filter_by(
        headquarters_id=headquarters_id,
        status=ManagerApplication.STATUS_APPROVED,
        deleted_at=None
    ).all()
    # 仅保留申请人为店长(role_type=3)的记录，避免第三方质检出现在店长管理列表中
    user_ids = list({a.user_id for a in applications})
    if not user_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200

    users = User.query.filter(
        User.id.in_(user_ids),
        User.deleted_at.is_(None),
        User.role_type == 3  # 只选店长
    ).all()
    user_map = {u.id: u for u in users}
    # 该总部下每个店长负责的店铺（未删）
    stores_q = Store.query.filter_by(
        headquarters_id=headquarters_id,
        deleted_at=None
    ).filter(Store.manager_id.isnot(None)).all()
    manager_stores = {}  # manager_id -> [store]
    for s in stores_q:
        manager_stores.setdefault(s.manager_id, []).append(s)

    out = []
    for uid in user_ids:
        u = user_map.get(uid)
        if not u:
            continue
        stores = manager_stores.get(uid) or []
        stores_count = len(stores)
        is_assigned = stores_count > 0
        if assigned is not None:
            if assigned == 1 and not is_assigned:
                continue
            if assigned == 0 and is_assigned:
                continue
        if keyword:
            nick = (u.nickname or '').lower()
            ph = (u.phone or '')
            kw = keyword.lower()
            if kw not in nick and kw not in ph:
                continue
        if region:
            addrs = [s.address or '' for s in stores]
            if not any(region in a for a in addrs):
                continue
        store_names = [s.name for s in stores[:5]]
        region_summary = ''
        if stores:
            addrs = [s.address or '' for s in stores[:3]]
            region_summary = '、'.join(addrs) if addrs else ''
        out.append({
            'id': u.id,
            'nickname': u.nickname,
            'phone': u.phone,
            'address': str(u.address) if getattr(u, 'address', None) else None,
            'stores_count': stores_count,
            'assigned': is_assigned,
            'store_names': store_names,
            'region_summary': region_summary,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@manager_app_bp.route('/my-headquarters', methods=['GET'])
def list_my_headquarters():
    """
    店长查看已加入的总部列表（用于个人页展示、退出入口）
    参数：user_id（当前用户/店长ID）
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    applications = ManagerApplication.query.filter_by(
        user_id=user_id,
        status=ManagerApplication.STATUS_APPROVED,
        deleted_at=None
    ).all()
    hq_ids = list({a.headquarters_id for a in applications})
    if not hq_ids:
        return jsonify({'code': 200, 'message': '获取成功', 'data': []}), 200
    users = User.query.filter(User.id.in_(hq_ids), User.deleted_at.is_(None)).all()
    hq_map = {u.id: u for u in users}
    out = []
    for a in applications:
        hq = hq_map.get(a.headquarters_id)
        if not hq:
            continue
        out.append({
            'headquarters_id': a.headquarters_id,
            'headquarters_nickname': hq.nickname,
            'application_id': a.id,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@manager_app_bp.route('/revoke', methods=['POST'])
def revoke_manager():
    """
    总部撤销店长：解绑该总部下该店长负责的所有店铺，并软删申请记录（撤销后该用户可再次申请）
    参数：user_id（店长用户ID）, headquarters_id（总部ID）
    """
    from datetime import datetime
    data = request.get_json() or {}
    try:
        user_id = int(data.get('user_id')) if data.get('user_id') is not None else None
        headquarters_id = int(data.get('headquarters_id')) if data.get('headquarters_id') is not None else None
    except (TypeError, ValueError):
        user_id = headquarters_id = None
    if not user_id or not headquarters_id:
        return jsonify({'code': 400, 'message': 'user_id 和 headquarters_id 不能为空'}), 400

    app = ManagerApplication.query.filter_by(
        user_id=user_id,
        headquarters_id=headquarters_id,
        status=ManagerApplication.STATUS_APPROVED,
        deleted_at=None
    ).first()
    if not app:
        return jsonify({'code': 400, 'message': '该用户不是本总部已通过店长'}), 400

    now = datetime.utcnow()
    stores = Store.query.filter_by(
        headquarters_id=headquarters_id,
        manager_id=user_id,
        deleted_at=None
    ).all()
    for s in stores:
        s.manager_id = None
    from app.models import ManagerNotification
    for s in stores:
        ManagerNotification.query.filter_by(store_id=s.id).update({ManagerNotification.user_id: None})
    app.deleted_at = now
    from app.routes.notification import create_manager_notification
    create_manager_notification(
        user_id, 'revoke',
        '您已被撤销店长资格',
        '总部已解除您的店长资格，您负责的 %d 家店铺已解绑，可再次申请加入。' % len(stores),
    )
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '已撤销店长，其负责的店铺已解绑，该用户可再次申请',
        'data': {'cleared_stores': len(stores)}
    }), 200


@manager_app_bp.route('/quit', methods=['POST'])
def quit_headquarters():
    """
    店长主动退出总部：解绑该总部下本人负责的所有店铺，并软删申请记录（退出后可再次申请同一总部）
    参数：user_id（当前店长用户ID）, headquarters_id（要退出的总部ID）
    """
    from datetime import datetime
    data = request.get_json() or {}
    try:
        user_id = int(data.get('user_id')) if data.get('user_id') is not None else None
        headquarters_id = int(data.get('headquarters_id')) if data.get('headquarters_id') is not None else None
    except (TypeError, ValueError):
        user_id = headquarters_id = None
    if not user_id or not headquarters_id:
        return jsonify({'code': 400, 'message': 'user_id 和 headquarters_id 不能为空'}), 400

    app = ManagerApplication.query.filter_by(
        user_id=user_id,
        headquarters_id=headquarters_id,
        status=ManagerApplication.STATUS_APPROVED,
        deleted_at=None
    ).first()
    if not app:
        return jsonify({'code': 400, 'message': '您不是该总部的店长或已退出'}), 400

    now = datetime.utcnow()
    stores = Store.query.filter_by(
        headquarters_id=headquarters_id,
        manager_id=user_id,
        deleted_at=None
    ).all()
    for s in stores:
        s.manager_id = None
    from app.models import ManagerNotification
    for s in stores:
        ManagerNotification.query.filter_by(store_id=s.id).update({ManagerNotification.user_id: None})
    app.deleted_at = now
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '已退出该总部，所有店铺已解绑，您可再次申请',
        'data': {'cleared_stores': len(stores)}
    }), 200


@manager_app_bp.route('', methods=['POST'])
def create_application():
    """
    用户提交店长申请（申请成为某总部的店长）
    参数：user_id, headquarters_id, remark（可选）
    """
    data = request.get_json() or {}
    try:
        user_id = data.get('user_id')
        headquarters_id = data.get('headquarters_id')
        if user_id is None or headquarters_id is None:
            return jsonify({'code': 400, 'message': 'user_id 和 headquarters_id 不能为空'}), 400
        user_id = int(user_id)
        headquarters_id = int(headquarters_id)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': 'user_id 和 headquarters_id 须为有效数字'}), 400

    # 校验用户和总部存在
    applicant = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not applicant:
        return jsonify({'code': 400, 'message': '用户不存在'}), 400
    head = User.query.filter_by(id=headquarters_id, deleted_at=None).first()
    if not head:
        return jsonify({'code': 400, 'message': '总部不存在'}), 400
    if head.role_type != 1:
        return jsonify({'code': 400, 'message': '目标不是总部账号'}), 400

    # 同一用户对同一总部只能有一条未删除的申请，且不能重复通过
    existing = ManagerApplication.query.filter_by(
        user_id=user_id,
        headquarters_id=headquarters_id,
        deleted_at=None
    ).first()
    if existing:
        if existing.status == ManagerApplication.STATUS_APPROVED:
            return jsonify({'code': 400, 'message': '您已是该总部店长'}), 400
        if existing.status == ManagerApplication.STATUS_PENDING:
            return jsonify({'code': 400, 'message': '您已提交过申请，请等待审批'}), 400
        # 已拒绝的可以重新申请，这里选择允许：新建一条

    app = ManagerApplication(
        user_id=user_id,
        headquarters_id=headquarters_id,
        status=ManagerApplication.STATUS_PENDING,
        remark=(data.get('remark') or '').strip() or None,
    )
    try:
        db.session.add(app)
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return jsonify({'code': 500, 'message': '提交失败：' + str(e)}), 500
    return jsonify({
        'code': 200,
        'message': '申请已提交',
        'data': {
            'id': app.id,
            'status': app.status,
            'created_at': app.created_at.isoformat() if app.created_at else None,
        }
    }), 200


@manager_app_bp.route('/<int:app_id>', methods=['PUT'])
def review_application(app_id):
    """
    总部审批店长申请：通过或拒绝
    参数：status（1=通过 2=拒绝）, review_remark（可选）, reviewer_id（可选，审批人）
    """
    data = request.get_json() or {}
    status = data.get('status')
    if status not in (1, 2):
        return jsonify({'code': 400, 'message': 'status 须为 1（通过）或 2（拒绝）'}), 400

    app = ManagerApplication.query.filter_by(id=app_id, deleted_at=None).first()
    if not app:
        return jsonify({'code': 404, 'message': '申请不存在'}), 404
    if app.status != ManagerApplication.STATUS_PENDING:
        return jsonify({'code': 400, 'message': '该申请已审批'}), 400

    from datetime import datetime
    now = datetime.utcnow()
    # 通过前校验：该用户是否已是其他总部的店长（一人只能加入一个总部）
    if status == ManagerApplication.STATUS_APPROVED:
        other = ManagerApplication.query.filter(
            ManagerApplication.user_id == app.user_id,
            ManagerApplication.headquarters_id != app.headquarters_id,
            ManagerApplication.status == ManagerApplication.STATUS_APPROVED,
            ManagerApplication.deleted_at.is_(None)
        ).first()
        if other:
            return jsonify({'code': 400, 'message': '该用户已是其他总部的店长，无法加入本总部'}), 400

    app.status = status
    app.review_remark = (data.get('review_remark') or '').strip() or None
    app.reviewer_id = data.get('reviewer_id')
    app.reviewed_at = now
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '已通过' if status == 1 else '已拒绝',
        'data': {
            'id': app.id,
            'status': app.status,
            'reviewed_at': app.reviewed_at.isoformat() if app.reviewed_at else None,
        }
    }), 200


