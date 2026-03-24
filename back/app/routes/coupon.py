"""
优惠券相关路由
处理用户优惠券列表/详情、店长核销接口

函数清单：
1. _coupon_status_display() - 券状态展示计算（有效/已使用/已过期）
2. list_my_coupons() - 我的优惠券列表（筛选：金额、有效性；搜索：店铺名）
3. get_coupon_detail() - 优惠券详情（展示激活码、二维码用）
4. verify_coupon() - 店长核销（输入激活码或扫码后调此接口）

关键耦合点：
- 优惠券与任务完成链路强绑定（任务奖励发券 -> 店长核销）
- 状态展示同时依赖数据库 status 与有效期时间窗口
"""

from flask import Blueprint, request, jsonify
from datetime import datetime
from app import db
from app.models import Coupon, Task, Store, User

coupon_bp = Blueprint('coupon', __name__, url_prefix='/api/coupons')


def _coupon_status_display(coupon):
    """根据 status 与有效期返回展示用状态。"""
    if coupon.status == Coupon.STATUS_USED:
        return 1, '已使用'
    if coupon.status == Coupon.STATUS_EXPIRED:
        return 2, '已过期'
    now = datetime.utcnow()
    if coupon.valid_until and coupon.valid_until < now:
        return 2, '已过期'
    return 0, '有效'


@coupon_bp.route('/my', methods=['GET'])
def list_my_coupons():
    """
    我的优惠券列表
    参数：user_id（必填）, status（可选 0/1/2）, amount_min/amount_max（可选）, store_keyword（可选，店铺名模糊）
    返回：列表，每项含 id, code, amount, valid_from, valid_until, status, status_text, store_name, store_id
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    status_filter = request.args.get('status', type=int)  # 0 有效 1 已使用 2 已过期
    amount_min = request.args.get('amount_min', type=float)
    amount_max = request.args.get('amount_max', type=float)
    store_keyword = (request.args.get('store_keyword') or '').strip()

    q = Coupon.query.filter_by(user_id=user_id, deleted_at=None)
    if amount_min is not None:
        q = q.filter(Coupon.amount >= amount_min)
    if amount_max is not None:
        q = q.filter(Coupon.amount <= amount_max)
    q = q.order_by(Coupon.created_at.desc())
    coupons = q.all()

    out = []
    for c in coupons:
        status_val, status_text = _coupon_status_display(c)
        if status_filter is not None and status_val != status_filter:
            continue
        store_name = None
        store_id = None
        if c.related_task_id:
            task = Task.query.filter_by(id=c.related_task_id, deleted_at=None).first()
            if task and task.store_id:
                store = Store.query.filter_by(id=task.store_id, deleted_at=None).first()
                if store:
                    store_name = store.name
                    store_id = store.id
        if store_keyword and (not store_name or store_keyword not in store_name):
            continue
        out.append({
            'id': c.id,
            'code': c.code,
            'amount': float(c.amount or 0),
            'valid_from': c.valid_from.isoformat() + 'Z' if c.valid_from else None,
            'valid_until': c.valid_until.isoformat() + 'Z' if c.valid_until else None,
            'status': status_val,
            'status_text': status_text,
            'store_name': store_name or '—',
            'store_id': store_id,
        })
    return jsonify({'code': 200, 'data': out}), 200


@coupon_bp.route('/<int:coupon_id>', methods=['GET'])
def get_coupon_detail(coupon_id):
    """
    优惠券详情（用于展示激活码与二维码）
    参数：user_id（必填，校验归属）
    返回：id, code, amount, valid_from, valid_until, status, status_text, store_name, store_id
    """
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    c = Coupon.query.filter_by(id=coupon_id, user_id=user_id, deleted_at=None).first()
    if not c:
        return jsonify({'code': 404, 'message': '优惠券不存在或无权查看'}), 404
    status_val, status_text = _coupon_status_display(c)
    store_name = None
    store_id = None
    if c.related_task_id:
        task = Task.query.filter_by(id=c.related_task_id, deleted_at=None).first()
        if task and task.store_id:
            store = Store.query.filter_by(id=task.store_id, deleted_at=None).first()
            if store:
                store_name = store.name
                store_id = store.id
    return jsonify({
        'code': 200,
        'data': {
            'id': c.id,
            'code': c.code,
            'amount': float(c.amount or 0),
            'valid_from': c.valid_from.isoformat() + 'Z' if c.valid_from else None,
            'valid_until': c.valid_until.isoformat() + 'Z' if c.valid_until else None,
            'status': status_val,
            'status_text': status_text,
            'store_name': store_name or '—',
            'store_id': store_id,
        }
    }), 200


@coupon_bp.route('/verify', methods=['POST'])
def verify_coupon():
    """
    店长核销优惠券
    参数（JSON）：code（必填）, store_id（必填，当前店长管理的店铺）, user_id（可选，当前店长 user_id 用于鉴权）
    校验：券存在、未使用、在有效期内、券所属任务对应店铺与 store_id 一致
    成功：更新 status=已使用、used_at、used_store_id
    """
    data = request.get_json() or {}
    code = (data.get('code') or '').strip()
    try:
        store_id = int(data.get('store_id')) if data.get('store_id') is not None else None
    except (TypeError, ValueError):
        store_id = None
    try:
        manager_id = int(data.get('user_id')) if data.get('user_id') is not None else None
    except (TypeError, ValueError):
        manager_id = None
    if not code:
        return jsonify({'code': 400, 'message': '请填写优惠券码'}), 400
    if not store_id:
        return jsonify({'code': 400, 'message': 'store_id 不能为空'}), 400

    coupon = Coupon.query.filter_by(code=code.upper(), deleted_at=None).first()
    if not coupon:
        return jsonify({'code': 404, 'message': '优惠券码不存在'}), 404
    if coupon.status != Coupon.STATUS_UNUSED:
        return jsonify({'code': 400, 'message': '该优惠券已使用或已过期'}), 400
    now = datetime.utcnow()
    if coupon.valid_from and coupon.valid_from > now:
        return jsonify({'code': 400, 'message': '该优惠券尚未到使用时间'}), 400
    if coupon.valid_until and coupon.valid_until < now:
        coupon.status = Coupon.STATUS_EXPIRED
        db.session.commit()
        return jsonify({'code': 400, 'message': '该优惠券已过期'}), 400

    task = Task.query.filter_by(id=coupon.related_task_id, deleted_at=None).first() if coupon.related_task_id else None
    if not task or task.store_id != store_id:
        return jsonify({'code': 403, 'message': '该优惠券仅限指定店铺使用，当前店铺不匹配'}), 403
    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 400, 'message': '店铺不存在'}), 400
    if manager_id and store.manager_id != manager_id:
        return jsonify({'code': 403, 'message': '您无权核销该店铺的优惠券'}), 403

    coupon.status = Coupon.STATUS_USED
    coupon.used_at = now
    coupon.used_store_id = store_id
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '核销成功',
        'data': {
            'coupon_id': coupon.id,
            'amount': float(coupon.amount or 0),
            'store_name': store.name,
        }
    }), 200
