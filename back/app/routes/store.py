"""
店铺相关路由
处理店铺管理、查询等API接口

函数清单：
1. _haversine_km() - 地理距离计算（公里）
2. _store_cuisine_list() - 店铺菜系字段标准化为 list
3. create_store() - 创建店铺（总部）
4. get_store_list() - 获取店铺列表
5. get_stores_for_feedback() - 自发点评可选店铺列表
6. get_store_detail() - 获取店铺详情
7. update_store() - 更新店铺信息
8. delete_store() - 删除店铺（软删除）

执行流程：
客户端请求 → 路由函数接收参数 → 参数验证 → 调用services层业务逻辑 → 返回JSON响应

关键耦合点：
- 店铺负责人变更会联动消息通知与店长工作台数据归属
- 店铺地理信息被任务推荐逻辑复用，坐标字段精度会影响分发结果
"""

from flask import Blueprint, request, jsonify
from math import radians, sin, cos, asin, sqrt
from sqlalchemy import or_
from app import db
from app.models import Store, User, Task, UserProfile, ManagerNotification
from app.routes.notification import create_manager_notification


def _haversine_km(lat1, lon1, lat2, lon2):
    """计算两点大圆距离（公里）。"""
    try:
        lat1, lon1, lat2, lon2 = float(lat1), float(lon1), float(lat2), float(lon2)
    except (TypeError, ValueError):
        return None
    R = 6371.0
    rlat1, rlon1, rlat2, rlon2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = rlat2 - rlat1
    dlon = rlon2 - rlon1
    a = sin(dlat / 2.0) ** 2 + cos(rlat1) * cos(rlat2) * sin(dlon / 2.0) ** 2
    c = 2 * asin(sqrt(a))
    return R * c

# 创建蓝图，url_prefix='/api/stores'
store_bp = Blueprint('store', __name__, url_prefix='/api/stores')


def _store_cuisine_list(store):
    """返回店铺菜系列表，保证为 list（cuisine 已改为 JSON 数组）。"""
    c = getattr(store, 'cuisine', None)
    if isinstance(c, list):
        return c
    if c is None:
        return []
    return [str(c)]


@store_bp.route('', methods=['POST'])
def create_store():
    """
    创建店铺接口
    功能：总部注册新店铺
    调用情况：总部添加店铺时调用
    参数：{
        "name": "店铺名称",
        "address": "地址",
        "detail_address": "详细地址",
        "latitude": 39.9042,
        "longitude": 116.4074,
        "headquarters_id": 1,
        "manager_id": 3,  # 可选
        "phone": "联系电话",
        "description": "店铺描述"
    }
    返回：创建的店铺信息
    """
    data = request.get_json() or {}
    name = (data.get('name') or '').strip()
    address = (data.get('address') or '').strip()
    latitude = data.get('latitude')
    longitude = data.get('longitude')
    headquarters_id = data.get('headquarters_id')

    if not name:
        return jsonify({'code': 400, 'message': '店铺名称不能为空'}), 400
    if not address:
        return jsonify({'code': 400, 'message': '地址不能为空'}), 400
    if headquarters_id is None:
        return jsonify({'code': 400, 'message': 'headquarters_id 不能为空'}), 400
    if latitude is None or longitude is None:
        return jsonify({'code': 400, 'message': '经纬度不能为空'}), 400
    try:
        lat_f = float(latitude)
        lng_f = float(longitude)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': '经纬度格式无效'}), 400

    # 可选：校验总部用户存在（role_type=1）
    head = User.query.filter_by(id=headquarters_id, deleted_at=None).first()
    if not head:
        return jsonify({'code': 400, 'message': '总部用户不存在'}), 400
    if head.role_type != 1:
        return jsonify({'code': 403, 'message': '仅总部可创建店铺'}), 403

    business_hours = (data.get('business_hours') or '').strip() or None
    raw_cuisine = data.get('cuisine')
    if isinstance(raw_cuisine, list):
        cuisine = [str(x).strip() for x in raw_cuisine if x]
    elif raw_cuisine is not None and raw_cuisine != '':
        cuisine = [str(raw_cuisine).strip()]
    else:
        cuisine = None
    signature_dishes = data.get('signature_dishes')
    if signature_dishes is not None and not isinstance(signature_dishes, list):
        signature_dishes = [str(x).strip() for x in (signature_dishes or [])] if signature_dishes else []
    elif isinstance(signature_dishes, list):
        signature_dishes = [str(x).strip() for x in signature_dishes if x]
    else:
        signature_dishes = None

    new_store = Store(
        name=name,
        address=address,
        detail_address=data.get('detail_address') or None,
        latitude=lat_f,
        longitude=lng_f,
        headquarters_id=headquarters_id,
        manager_id=data.get('manager_id'),
        phone=data.get('phone') or None,
        description=data.get('description') or None,
        business_hours=business_hours,
        cuisine=cuisine,
        signature_dishes=signature_dishes
    )
    db.session.add(new_store)
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '店铺创建成功',
        'data': {
            'id': new_store.id,
            'name': new_store.name,
            'address': new_store.address,
            'latitude': float(new_store.latitude),
            'longitude': float(new_store.longitude),
            'headquarters_id': new_store.headquarters_id,
            'status': new_store.status,
            'business_hours': new_store.business_hours,
            'cuisine': _store_cuisine_list(new_store),
            'signature_dishes': new_store.signature_dishes if isinstance(getattr(new_store, 'signature_dishes', None), list) else []
        }
    }), 200


@store_bp.route('', methods=['GET'])
def get_store_list():
    """
    获取店铺列表接口
    功能：根据条件筛选店铺列表
    调用情况：查看店铺列表时调用
    参数：URL参数
        - headquarters_id: 总部ID（筛选某总部下的店铺）
        - manager_id: 店长ID（筛选该店长管理的店铺，店长端本店列表）
        - status: 店铺状态（0~4）
        - region: 地域关键词，对 address 模糊匹配（如「江西省」或「江西省南昌市」）
        - has_task: 是否筛选有任务的店铺，1=仅含任务，0=仅无任务，不传=全部
    """
    headquarters_id = request.args.get('headquarters_id', type=int)
    manager_id = request.args.get('manager_id', type=int)
    status = request.args.get('status', type=int)
    region = (request.args.get('region') or '').strip()
    has_task = request.args.get('has_task', type=int)
    
    # TODO: 调用services层：store_service.get_store_list(...)
    # 临时实现：直接操作数据库
    query = Store.query.filter_by(deleted_at=None)
    
    if headquarters_id:
        query = query.filter_by(headquarters_id=headquarters_id)
    if manager_id:
        query = query.filter_by(manager_id=manager_id)
    if status is not None:
        query = query.filter_by(status=status)
    if region:
        query = query.filter(Store.address.contains(region))
    if has_task is not None:
        if has_task == 1:
            query = query.join(Task, (Task.store_id == Store.id) & (Task.deleted_at.is_(None))).distinct()
        else:
            subq = db.session.query(Task.store_id).filter(Task.deleted_at.is_(None)).distinct()
            query = query.filter(~Store.id.in_(subq))
    
    stores = query.order_by(Store.created_at.desc()).limit(100).all()
    out = []
    for s in stores:
        item = {
            'id': s.id,
            'name': s.name,
            'address': s.address,
            'latitude': float(s.latitude) if s.latitude else None,
            'longitude': float(s.longitude) if s.longitude else None,
            'status': s.status,
            'phone': s.phone,
            'manager_id': int(s.manager_id) if s.manager_id else None,
            'manager_nickname': None,
            'business_hours': getattr(s, 'business_hours', None) or None,
            'cuisine': _store_cuisine_list(s),
            'signature_dishes': getattr(s, 'signature_dishes', None) if isinstance(getattr(s, 'signature_dishes', None), list) else [],
        }
        if s.manager_id and getattr(s, 'manager', None):
            item['manager_nickname'] = s.manager.nickname if s.manager.nickname else None
        out.append(item)
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@store_bp.route('/for-feedback', methods=['GET'])
def get_stores_for_feedback():
    """
    自发点评用店铺列表（LBS）
    参数：user_id（必填）, latitude, longitude（必填，用户位置）, keyword（可选，店铺名/地址模糊）
    默认只返回距离 <= 可接受任务距离*2 的店铺，按距离升序；有关键词时按关键词筛选，可突破默认距离（最多100km），仍按距离排序
    """
    user_id = request.args.get('user_id', type=int)
    lat = request.args.get('latitude', type=float)
    lng = request.args.get('longitude', type=float)
    keyword = (request.args.get('keyword') or '').strip()
    if not user_id:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    if lat is None or lng is None:
        return jsonify({'code': 400, 'message': 'latitude、longitude 不能为空'}), 400

    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    profile = UserProfile.query.filter_by(user_id=user_id).first()
    limits_km = []
    if user and getattr(user, 'max_accept_distance', None):
        try:
            limits_km.append(float(user.max_accept_distance) / 1000.0)
        except (TypeError, ValueError):
            pass
    if profile and getattr(profile, 'max_task_distance', None):
        try:
            limits_km.append(float(profile.max_task_distance) / 1000.0)
        except (TypeError, ValueError):
            pass
    default_max_km = min([d for d in limits_km if d and d > 0] or [10.0]) * 2.0
    search_max_km = 100.0

    # 点评可见店铺：营业(1) + 营业整改(3)
    query = Store.query.filter(
        Store.deleted_at.is_(None),
        Store.status.in_([1, 3]),
    )
    if keyword:
        query = query.filter(
            or_(
                Store.name.contains(keyword),
                Store.address.contains(keyword),
            )
        )
    stores = query.all()

    out = []
    for s in stores:
        dist_km = _haversine_km(lat, lng, s.latitude, s.longitude)
        if dist_km is None:
            continue
        if not keyword and dist_km > default_max_km:
            continue
        if keyword and dist_km > search_max_km:
            continue
        out.append({
            'id': s.id,
            'name': s.name,
            'address': s.address or '',
            'latitude': float(s.latitude) if s.latitude else None,
            'longitude': float(s.longitude) if s.longitude else None,
            'distance_km': round(dist_km, 2),
            'phone': getattr(s, 'phone', None),
        })
    out.sort(key=lambda x: x['distance_km'])
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@store_bp.route('/<int:store_id>', methods=['GET'])
def get_store_detail(store_id):
    """
    获取店铺详情接口
    功能：获取单个店铺的详细信息
    调用情况：查看店铺详情时调用
    参数：URL路径中的store_id
    返回：店铺详细信息
    """
    
    # TODO: 调用services层：store_service.get_store_detail(store_id)
    # 临时实现：直接操作数据库
    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    
    if not store:
        return jsonify({'code': 404, 'message': '店铺不存在'}), 404

    # 保证所有字段可 JSON 序列化（避免 Decimal/非 list 的 image_urls 等导致 500）
    image_urls = getattr(store, 'image_urls', None)
    if image_urls is None or not isinstance(image_urls, list):
        image_urls = []

    manager_nickname = None
    if store.manager_id and getattr(store, 'manager', None):
        manager_nickname = store.manager.nickname if store.manager.nickname else None

    signature_dishes = getattr(store, 'signature_dishes', None)
    if not isinstance(signature_dishes, list):
        signature_dishes = []
    cuisine_list = _store_cuisine_list(store)

    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': {
            'id': int(store.id),
            'name': str(store.name) if store.name else '',
            'address': str(store.address) if store.address else '',
            'detail_address': str(store.detail_address) if store.detail_address else None,
            'latitude': float(store.latitude) if store.latitude is not None else None,
            'longitude': float(store.longitude) if store.longitude is not None else None,
            'headquarters_id': int(store.headquarters_id) if store.headquarters_id is not None else None,
            'manager_id': int(store.manager_id) if store.manager_id is not None else None,
            'manager_nickname': str(manager_nickname) if manager_nickname else None,
            'status': int(store.status) if store.status is not None else 1,
            'phone': str(store.phone) if store.phone else None,
            'description': str(store.description) if store.description else None,
            'business_hours': getattr(store, 'business_hours', None) or None,
            'cuisine': cuisine_list,
            'signature_dishes': signature_dishes,
            'image_urls': image_urls,
            'created_at': store.created_at.isoformat() if store.created_at else None
        }
    }), 200


@store_bp.route('/<int:store_id>', methods=['PUT'])
def update_store(store_id):
    """
    更新店铺信息接口
    功能：总部可改全部；店长仅可改本店 phone、detail_address、description、status
    参数：JSON 含 user_id（必填），其余为店铺字段
    返回：更新后的店铺信息
    """
    data = request.get_json() or {}
    user_id = data.get('user_id')
    if user_id is None:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    try:
        user_id = int(user_id)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': 'user_id 无效'}), 400

    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 404, 'message': '店铺不存在'}), 404

    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user:
        return jsonify({'code': 403, 'message': '用户不存在'}), 403

    if user.role_type == 1:
        # 总部：允许更新全部字段
        if 'name' in data and data['name'] is not None:
            store.name = data['name'].strip() or store.name
        if 'address' in data and data['address'] is not None:
            store.address = data['address'].strip() or store.address
        if 'detail_address' in data:
            store.detail_address = data['detail_address']
        if 'phone' in data:
            store.phone = data['phone']
        if 'description' in data:
            store.description = data['description']
        if 'status' in data and data['status'] is not None:
            if data['status'] not in (0, 1, 2, 3, 4):
                return jsonify({'code': 400, 'message': 'status 应为 0~4'}), 400
            store.status = data['status']
        if 'manager_id' in data:
            new_manager_id = data['manager_id']
            old_manager_id = store.manager_id
            store.manager_id = new_manager_id
            if new_manager_id and int(new_manager_id) != int(old_manager_id or 0):
                create_manager_notification(
                    int(new_manager_id), 'assign',
                    '您已被指派为店铺店长',
                    '店铺「%s」已指派您为店长，请及时查看并管理。' % (store.name or ''),
                    store_id=store.id
                )
                # 该店铺下所有消息关联到新店长（原无店长时 user_id 为空的也归入）
                ManagerNotification.query.filter_by(store_id=store.id).update({ManagerNotification.user_id: int(new_manager_id)})
        if 'latitude' in data and data['latitude'] is not None:
            try:
                store.latitude = float(data['latitude'])
            except (TypeError, ValueError):
                return jsonify({'code': 400, 'message': 'latitude 格式无效'}), 400
        if 'longitude' in data and data['longitude'] is not None:
            try:
                store.longitude = float(data['longitude'])
            except (TypeError, ValueError):
                return jsonify({'code': 400, 'message': 'longitude 格式无效'}), 400
        if 'image_urls' in data:
            urls = data['image_urls']
            store.image_urls = urls if isinstance(urls, list) else []
        if 'business_hours' in data:
            store.business_hours = (data['business_hours'] or '').strip() or None
        if 'cuisine' in data:
            c = data['cuisine']
            store.cuisine = [str(x).strip() for x in c if x] if isinstance(c, list) else ([(c or '').strip()] if (c or '').strip() else [])
        if 'signature_dishes' in data:
            sd = data['signature_dishes']
            store.signature_dishes = [str(x).strip() for x in sd if x] if isinstance(sd, list) else []
    elif user.role_type == 3 and store.manager_id is not None and int(store.manager_id) == int(user_id):
        # 店长：允许更新本店 位置/地址、详细地址、电话、描述、状态（与总部编辑地址方式一致）
        if 'address' in data and data['address'] is not None:
            store.address = data['address'].strip() or store.address
        if 'detail_address' in data:
            store.detail_address = data['detail_address']
        if 'phone' in data:
            store.phone = data['phone']
        if 'description' in data:
            store.description = data['description']
        if 'status' in data and data['status'] is not None:
            if data['status'] not in (0, 1, 2, 3, 4):
                return jsonify({'code': 400, 'message': 'status 应为 0~4'}), 400
            store.status = data['status']
        if 'latitude' in data and data['latitude'] is not None:
            try:
                store.latitude = float(data['latitude'])
            except (TypeError, ValueError):
                return jsonify({'code': 400, 'message': 'latitude 格式无效'}), 400
        if 'longitude' in data and data['longitude'] is not None:
            try:
                store.longitude = float(data['longitude'])
            except (TypeError, ValueError):
                return jsonify({'code': 400, 'message': 'longitude 格式无效'}), 400
    else:
        return jsonify({'code': 403, 'message': '无权限修改该店铺'}), 403

    db.session.commit()

    sig_dishes = getattr(store, 'signature_dishes', None)
    if not isinstance(sig_dishes, list):
        sig_dishes = []
    return jsonify({
        'code': 200,
        'message': '更新成功',
        'data': {
            'id': store.id,
            'name': store.name,
            'address': store.address,
            'latitude': float(store.latitude),
            'longitude': float(store.longitude),
            'manager_id': store.manager_id,
            'status': store.status,
            'business_hours': getattr(store, 'business_hours', None),
            'cuisine': _store_cuisine_list(store),
            'signature_dishes': sig_dishes
        }
    }), 200


@store_bp.route('/<int:store_id>', methods=['DELETE'])
def delete_store(store_id):
    """
    删除店铺接口（软删除），仅总部可调用
    参数：JSON 含 user_id（必填）
    返回：删除成功消息
    """
    data = request.get_json() or {}
    user_id = data.get('user_id')
    if user_id is None:
        return jsonify({'code': 400, 'message': 'user_id 不能为空'}), 400
    try:
        user_id = int(user_id)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': 'user_id 无效'}), 400

    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user or user.role_type != 1:
        return jsonify({'code': 403, 'message': '仅总部可删除店铺'}), 403

    store = Store.query.filter_by(id=store_id, deleted_at=None).first()
    if not store:
        return jsonify({'code': 404, 'message': '店铺不存在'}), 404

    from datetime import datetime
    store.deleted_at = datetime.utcnow()
    db.session.commit()

    return jsonify({'code': 200, 'message': '删除成功'}), 200

