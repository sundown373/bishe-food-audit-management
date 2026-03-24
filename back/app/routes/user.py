"""
用户相关路由
处理用户注册、登录、个人信息管理等 API 接口

一、文件功能说明
- 提供与用户相关的 REST API：注册、登录、查询/修改个人信息、查询评级历史
- 与数据库中的 `users`、`user_rating_history` 表对应，使用 Flask‑SQLAlchemy ORM 进行数据读写
- 当前业务逻辑暂时写在路由函数中，后续可抽取到 services 层

二、函数清单与职责
1. get_openid()          - code 换 openid（微信登录前置）
2. register()            - 用户注册接口（微信登录 + 选择角色）
   - 根据微信 openid 判断用户是否已存在
   - 不存在：按前端选择的 role_type 创建新用户
   - 已存在：直接返回“用户已存在”及其角色信息（前端可视作登录）
3. login()               - 用户登录接口
   - 根据微信 openid 查找用户
   - 找到：更新 last_login_at，返回用户和角色信息（前端据此进入不同 UI）
   - 未找到：提示“用户不存在，请先注册”
4. _ensure_list(v)       - JSON 字段兼容转换（字符串/数组统一为 list）
5. _serialize_profile(p) - 用户画像序列化
6. _serialize_impact(i)  - 用户贡献度序列化
7. get_user_info()       - 获取当前用户信息
   - 根据 user_id 查询用户详细信息，用于个人中心展示
8. upload_avatar()       - 上传头像（优先 COS，失败回落本地）
9. update_user_info()    - 更新用户信息
   - 支持修改昵称、头像、手机号等基础信息
10. get_user_profile()   - 获取用户画像
11. update_user_profile()- 更新用户画像
12. search_headquarters()- 总部搜索（供申请绑定）
13. list_inspectors()    - 总部查看第三方质检列表
14. delete_inspector()   - 总部删除第三方质检账号（软删除）
15. get_user_rating_history() - 获取用户评级历史
   - 按时间倒序返回该用户的评级变化记录

三、角色体系与权限思路（职责等级制，简要说明）
- role_type 统一存放在 users 表中：
  - 1 = 总部：拥有最高权限，可管理店铺、发布任务、查看全局统计
  - 2 = 用户/匿名众测员：可以接任务、提交任务、自发反馈
  - 3 = 店长：在具备“用户能力”的基础上，额外拥有整改、申诉、本店查看等权限
  - 4 = 第三方质检：只负责查看待申诉工单并做出裁决
- 职责等级制：上级角色拥有下级角色的能力（例如：店长可以使用用户的功能，总部可以查看所有店铺数据等）

四、执行流程总览
客户端请求 → 路由函数接收 JSON / URL 参数 → 基本参数校验 →
（后续可调用 services 层）→ 使用 ORM（User/UserRatingHistory）访问数据库 → 返回统一 JSON 响应

五、开发阶段与模拟 openid
- 测试号无 AppSecret 时，前端使用固定模拟 openid（如 dev_openid_test），不请求 /openid。
- register、login 仅校验 wechat_openid 非空，不区分真实/模拟，模拟 openid 可直接使用。
- /openid 接口保留，正式小程序配置 AppID/AppSecret 后，前端可改回 code 换 openid 再登录/注册。
"""

from flask import Blueprint, request, jsonify, current_app
import os
import uuid
import json
import requests
from werkzeug.utils import secure_filename
from app import db
from app.models import User, UserRatingHistory, UserProfile, UserImpactScore

# 创建蓝图，url_prefix='/api/users'
user_bp = Blueprint('user', __name__, url_prefix='/api/users')


@user_bp.route('/openid', methods=['POST'])
def get_openid():
    """
    用微信小程序 wx.login 的 code 换取 openid。
    前端先 wx.login 得到 code，再请求本接口得到 openid，再用于登录/注册。
    开发阶段若使用模拟 openid，前端不会调用本接口；正式上线后可启用。
    """
    data = request.get_json() or {}
    code = data.get('code')
    if not code:
        return jsonify({'code': 400, 'message': '缺少 code 参数'}), 400

    app_id = current_app.config.get('WECHAT_APP_ID')
    app_secret = current_app.config.get('WECHAT_APP_SECRET')
    if not app_id or not app_secret:
        return jsonify({'code': 500, 'message': '服务端未配置微信 AppID/AppSecret'}), 500

    url = 'https://api.weixin.qq.com/sns/jscode2session'
    params = {
        'appid': app_id,
        'secret': app_secret,
        'js_code': code,
        'grant_type': 'authorization_code'
    }
    try:
        r = requests.get(url, params=params, timeout=10)
        body = r.json()
    except Exception as e:
        current_app.logger.warning('wechat jscode2session request fail: %s', e)
        return jsonify({'code': 500, 'message': '请求微信接口失败'}), 500

    if body.get('errcode'):
        return jsonify({
            'code': 400,
            'message': 'code 无效或已过期：' + (body.get('errmsg') or '')
        }), 400

    openid = body.get('openid')
    if not openid:
        return jsonify({'code': 500, 'message': '未获取到 openid'}), 500

    return jsonify({'code': 200, 'message': 'ok', 'data': {'openid': openid}}), 200


@user_bp.route('/register', methods=['POST'])
def register():
    """
    用户注册接口
    功能：通过微信openid注册用户，选择角色类型
    调用情况：微信小程序首次登录时调用
    参数：{
        "wechat_openid": "微信openid",
        "role_type": 2,  # 1=总部, 2=用户, 3=店长, 4=第三方质检
        "nickname": "昵称",
        "phone": "手机号"  # 可选
    }
    返回：注册成功的用户信息
    """
    data = request.get_json() or {}
    print('[Register] 收到注册请求:', {k: v for k, v in data.items() if k != 'wechat_openid'}, 'wechat_openid:', (data.get('wechat_openid') or '')[:20] + '...')

    # 参数提取与基本校验
    wechat_openid = data.get('wechat_openid')
    role_type = data.get('role_type', 2)  # 默认注册为普通用户/匿名众测员
    
    if not wechat_openid:
        return jsonify({'code': 400, 'message': '微信openid不能为空'}), 400
    # 校验角色类型是否在允许范围内
    valid_role_types = {1, 2, 3, 4}
    if role_type not in valid_role_types:
        return jsonify({'code': 400, 'message': 'role_type 非法，应为 1/2/3/4'}), 400

    # TODO: 调用 services 层：user_service.register_user()
    # 当前临时实现：直接操作数据库
    # 检查用户是否已存在（一个 openid 对应一个账号）
    existing_user = User.query.filter_by(wechat_openid=wechat_openid, deleted_at=None).first()
    if existing_user:
        return jsonify(
            {
                'code': 200,
                'message': '用户已存在',
                'data': {
                    'id': existing_user.id,
                    'role_type': existing_user.role_type,
                    'nickname': existing_user.nickname,
                    'rating': existing_user.rating,
                    'avatar_url': existing_user.avatar_url,
                },
            }
        ), 200
    
    # 创建新用户
    new_user = User(
        wechat_openid=wechat_openid,
        role_type=role_type,
        nickname=data.get('nickname'),
        phone=data.get('phone'),
        avatar_url=data.get('avatar_url'),
    )

    db.session.add(new_user)
    db.session.commit()
    print('[Register] 新用户已写入数据库 id=%s role_type=%s nickname=%s' % (new_user.id, new_user.role_type, new_user.nickname))

    return jsonify(
        {
            'code': 200,
            'message': '注册成功',
            'data': {
                'id': new_user.id,
                'role_type': new_user.role_type,
                'nickname': new_user.nickname,
                'rating': new_user.rating,
                'avatar_url': new_user.avatar_url,
            },
        }
    ), 200


@user_bp.route('/login', methods=['POST'])
def login():
    """
    用户登录接口
    功能：通过微信openid登录，更新最后登录时间
    调用情况：用户每次打开小程序时调用
    参数：{"wechat_openid": "微信openid"}
    返回：用户信息和登录状态
    """
    data = request.get_json() or {}
    wechat_openid = data.get('wechat_openid')
    
    if not wechat_openid:
        return jsonify({'code': 400, 'message': '微信openid不能为空'}), 400
    
    # TODO: 调用services层：user_service.login_user()
    # 临时实现：直接操作数据库
    user = User.query.filter_by(wechat_openid=wechat_openid, deleted_at=None).first()
    
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在，请先注册'}), 404
    
    # 更新最后登录时间
    from datetime import datetime
    user.last_login_at = datetime.utcnow()
    db.session.commit()
    
    return jsonify({
        'code': 200,
        'message': '登录成功',
        'data': {
            'id': user.id,
            'role_type': user.role_type,
            'nickname': user.nickname,
            'rating': user.rating,
            'avatar_url': user.avatar_url
        }
    }), 200


def _ensure_list(v):
    """确保 JSON 列返回为 list，若为字符串则 json.loads"""
    if v is None:
        return None
    if isinstance(v, list):
        return v
    if isinstance(v, str):
        try:
            out = json.loads(v)
            return out if isinstance(out, list) else ([out] if out is not None else None)
        except (TypeError, ValueError):
            return None
    return None


def _serialize_profile(p):
    """将 UserProfile 转为可 JSON 的 dict，p 可为 None；JSON 列统一返回 list/dict 避免前端拿到字符串"""
    if not p:
        return None
    def num(v):
        return float(v) if v is not None else None
    def dt(v):
        return v.isoformat() if v else None
    return {
        'identity_verified': p.identity_verified,
        'age_range': p.age_range,
        'occupation': p.occupation,
        'foodie_level': p.foodie_level,
        'verified_store_types': p.verified_store_types,
        'current_latitude': num(p.current_latitude),
        'current_longitude': num(p.current_longitude),
        'work_latitude': num(p.work_latitude),
        'work_longitude': num(p.work_longitude),
        'home_latitude': num(p.home_latitude),
        'home_longitude': num(p.home_longitude),
        'frequent_business_districts': p.frequent_business_districts,
        'last_activity_at': dt(p.last_activity_at),
        'tasks_today': p.tasks_today,
        'tasks_week': p.tasks_week,
        'tasks_total': p.tasks_total,
        'tasks_completed': p.tasks_completed,
        'tasks_pushed': p.tasks_pushed,
        'sum_completion_minutes': p.sum_completion_minutes,
        'count_completion_tasks': p.count_completion_tasks,
        'sum_response_minutes': p.sum_response_minutes,
        'count_response_events': p.count_response_events,
        'acceptance_rate': num(p.acceptance_rate),
        'completion_rate': num(p.completion_rate),
        'avg_completion_minutes': p.avg_completion_minutes,
        'avg_response_minutes': p.avg_response_minutes,
        'ai_score_sum': num(p.ai_score_sum),
        'ai_score_count': p.ai_score_count,
        'current_rating': p.current_rating,
        'rating_trend': p.rating_trend,
        'avg_ai_score': num(p.avg_ai_score),
        'preferred_time_slots': _ensure_list(p.preferred_time_slots),
        'preferred_price_ranges': p.preferred_price_ranges,
        'cuisine_preferences': _ensure_list(p.cuisine_preferences),
        'available_now': p.available_now,
        'available_until': dt(p.available_until),
        'max_task_distance': p.max_task_distance,
        'created_at': dt(p.created_at),
        'updated_at': dt(p.updated_at),
    }


def _serialize_impact(i):
    """将 UserImpactScore 转为可 JSON 的 dict，i 可为 None"""
    if not i:
        return None
    def num(v):
        return float(v) if v is not None else None
    return {
        'issues_identified': i.issues_identified,
        'issues_fixed': i.issues_fixed,
        'high_severity_issues': i.high_severity_issues,
        'sum_fix_time_hours': num(i.sum_fix_time_hours),
        'count_fix_events': i.count_fix_events,
        'store_fix_rate': num(i.store_fix_rate),
        'avg_fix_time': num(i.avg_fix_time),
        'impact_ranking': i.impact_ranking,
        'monthly_score': i.monthly_score,
    }


@user_bp.route('/info', methods=['GET'])
def get_user_info():
    """
    获取当前用户信息
    功能：根据用户ID获取详细信息
    参数：user_id（必填），detail=1 时同时返回用户画像与贡献度
    返回：用户详细信息；detail=1 时含 profile、impact 字段
    """
    user_id = request.args.get('user_id', type=int)
    detail = request.args.get('detail', type=int) == 1
    
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400
    
    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在'}), 404
    
    data = {
        'id': user.id,
        'role_type': user.role_type,
        'nickname': user.nickname,
        'phone': user.phone,
        'avatar_url': user.avatar_url,
        'address': str(user.address) if user.address else None,
        'rating': user.rating,
        'status': user.status,
        'last_login_at': user.last_login_at.isoformat() if user.last_login_at else None,
        'last_latitude': float(user.last_latitude) if user.last_latitude is not None else None,
        'last_longitude': float(user.last_longitude) if user.last_longitude is not None else None,
        'last_location_at': user.last_location_at.isoformat() if user.last_location_at else None,
        'max_accept_distance': user.max_accept_distance,
        'created_at': user.created_at.isoformat() if user.created_at else None,
        'updated_at': user.updated_at.isoformat() if user.updated_at else None,
    }
    if detail:
        profile = UserProfile.query.filter_by(user_id=user_id).first()
        impact = UserImpactScore.query.filter_by(user_id=user_id).first()
        data['profile'] = _serialize_profile(profile)
        data['impact'] = _serialize_impact(impact)
    
    return jsonify({'code': 200, 'message': '获取成功', 'data': data}), 200


ALLOWED_AVATAR_EXT = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'}


@user_bp.route('/upload-avatar', methods=['POST'])
def upload_avatar():
    """
    上传头像图片：优先腾讯云 COS，失败则落盘到本地 uploads/avatar，返回可访问 URL。
    参数：multipart/form-data，file 字段为图片文件。
    返回：{ code: 200, data: { avatar_url: 'https://...' 或 '/api/uploads/avatar/xxx.jpg' } }
    """
    f = request.files.get('file')
    if not f or not f.filename:
        return jsonify({'code': 400, 'message': '请选择图片文件'}), 400
    ext = (f.filename.rsplit('.', 1)[-1] or '').lower()
    if ext not in ALLOWED_AVATAR_EXT:
        return jsonify({'code': 400, 'message': '仅支持 png/jpg/gif/webp/bmp'}), 400
    content = f.read()
    filename = 'avatar_%s_%s.%s' % (uuid.uuid4().hex[:12], uuid.uuid4().hex[:8], ext)

    try:
        from io import BytesIO
        from app.services.cos_client import upload_file_to_cos
        key = 'uploads/avatar/' + filename
        avatar_url = upload_file_to_cos(
            bucket=None,
            key=key,
            fileobj=BytesIO(content),
            content_type=f.content_type or ('image/' + ext),
        )
    except Exception as e:
        current_app.logger.warning('upload avatar to COS fail: %s, fallback to local', e)
        import os
        upload_folder = current_app.config.get('UPLOAD_FOLDER') or os.path.join(
            os.path.dirname(os.path.dirname(__file__)), 'uploads'
        )
        avatar_dir = os.path.join(upload_folder, 'avatar')
        os.makedirs(avatar_dir, exist_ok=True)
        local_path = os.path.join(avatar_dir, filename)
        with open(local_path, 'wb') as out:
            out.write(content)
        avatar_url = '/api/uploads/avatar/' + filename

    return jsonify({'code': 200, 'message': '上传成功', 'data': {'avatar_url': avatar_url}}), 200


@user_bp.route('/info', methods=['PUT'])
def update_user_info():
    """
    更新用户信息
    功能：更新用户昵称、头像等信息
    调用情况：用户修改个人信息时调用
    参数：JSON格式的用户信息
    返回：更新后的用户信息
    """
    data = request.get_json()
    user_id = data.get('user_id')
    
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400
    
    # TODO: 调用services层：user_service.update_user_info(user_id, data)
    # 临时实现：直接操作数据库
    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在'}), 404
    
    # 更新 users 表字段
    if 'nickname' in data:
        user.nickname = (data['nickname'] or '').strip() or None
    if 'avatar_url' in data:
        user.avatar_url = (data['avatar_url'] or '').strip() or None
    if 'phone' in data:
        user.phone = (data['phone'] or '').strip() or None
    if 'address' in data:
        user.address = (data['address'] or '').strip() or None
    if 'max_accept_distance' in data:
        v = data['max_accept_distance']
        user.max_accept_distance = int(v) if v is not None and v != '' else None
    if 'last_latitude' in data:
        v = data['last_latitude']
        user.last_latitude = float(v) if v is not None and v != '' else None
    if 'last_longitude' in data:
        v = data['last_longitude']
        user.last_longitude = float(v) if v is not None and v != '' else None
    if user.last_latitude is not None or user.last_longitude is not None:
        from datetime import datetime
        user.last_location_at = datetime.utcnow()

    db.session.commit()
    
    return jsonify({
        'code': 200,
        'message': '更新成功',
        'data': {
            'id': user.id,
            'nickname': user.nickname,
            'avatar_url': user.avatar_url,
            'phone': user.phone,
            'address': str(user.address) if user.address else None,
            'max_accept_distance': user.max_accept_distance,
            'last_latitude': float(user.last_latitude) if user.last_latitude is not None else None,
            'last_longitude': float(user.last_longitude) if user.last_longitude is not None else None,
        }
    }), 200


@user_bp.route('/profile', methods=['GET'])
def get_user_profile():
    """获取用户画像，参数 user_id。若不存在则返回空对象（便于前端新建）。"""
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400
    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在'}), 404
    profile = UserProfile.query.filter_by(user_id=user_id).first()
    return jsonify({'code': 200, 'message': '获取成功', 'data': _serialize_profile(profile)}), 200


@user_bp.route('/profile', methods=['PUT'])
def update_user_profile():
    """
    创建或更新用户画像（匿名众测员）
    参数：JSON，user_id 必填；其余为可选画像字段。
    """
    data = request.get_json() or {}
    user_id = data.get('user_id')
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400
    user = User.query.filter_by(id=user_id, deleted_at=None).first()
    if not user:
        return jsonify({'code': 404, 'message': '用户不存在'}), 404

    profile = UserProfile.query.filter_by(user_id=user_id).first()
    if not profile:
        profile = UserProfile(user_id=user_id)
        db.session.add(profile)

    # 可更新字段（与 database 表一致）
    if 'identity_verified' in data:
        profile.identity_verified = 1 if data['identity_verified'] else 0
    if 'age_range' in data:
        profile.age_range = (data['age_range'] or '').strip() or None
    if 'occupation' in data:
        profile.occupation = (data['occupation'] or '').strip() or None
    if 'foodie_level' in data:
        v = data['foodie_level']
        profile.foodie_level = int(v) if v is not None and v != '' else None
    if 'verified_store_types' in data:
        profile.verified_store_types = data['verified_store_types']  # list
    if 'max_task_distance' in data:
        v = data['max_task_distance']
        profile.max_task_distance = int(v) if v is not None and v != '' else None
    if 'preferred_time_slots' in data:
        profile.preferred_time_slots = data['preferred_time_slots']  # list
    if 'preferred_price_ranges' in data:
        profile.preferred_price_ranges = data['preferred_price_ranges']
    if 'cuisine_preferences' in data:
        profile.cuisine_preferences = data['cuisine_preferences']
    if 'available_now' in data:
        profile.available_now = 1 if data['available_now'] else 0
    if 'available_until' in data:
        from datetime import datetime
        val = data['available_until']
        if val is None or val == '':
            profile.available_until = None
        elif isinstance(val, str):
            try:
                profile.available_until = datetime.fromisoformat(val.replace('Z', '+00:00'))
            except ValueError:
                pass
    if 'frequent_business_districts' in data:
        profile.frequent_business_districts = data['frequent_business_districts']

    db.session.commit()
    return jsonify({'code': 200, 'message': '更新成功', 'data': _serialize_profile(profile)}), 200


@user_bp.route('/headquarters-search', methods=['GET'])
def search_headquarters():
    """
    模糊搜索总部列表（用于店长「加入总部申请」）
    参数：keyword（可选），对昵称、手机号模糊匹配
    返回：role_type=1 的用户列表，id、nickname、phone
    """
    from sqlalchemy import or_
    keyword = (request.args.get('keyword') or '').strip()
    query = User.query.filter_by(role_type=1, deleted_at=None)
    if keyword:
        kw = '%' + keyword + '%'
        query = query.filter(
            or_(
                User.nickname.isnot(None) & User.nickname.like(kw),
                User.phone.isnot(None) & User.phone.like(kw)
            )
        )
    users = query.order_by(User.id.desc()).limit(50).all()
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': [{'id': u.id, 'nickname': u.nickname, 'phone': u.phone} for u in users]
    }), 200


@user_bp.route('/inspectors', methods=['GET'])
def list_inspectors():
    """
    总部查看第三方质检列表
    参数：headquarters_id（可选，仅返回已与该总部绑定的第三方）、keyword（可选，按昵称/手机号模糊）
    返回：role_type=4 的用户基本信息列表
    """
    from sqlalchemy import or_
    from app.models import ManagerApplication
    keyword = (request.args.get('keyword') or '').strip()
    headquarters_id = request.args.get('headquarters_id', type=int)
    query = User.query.filter_by(role_type=4, deleted_at=None)
    if headquarters_id:
        # 仅包含在该总部下已通过申请的第三方
        query = query.join(
            ManagerApplication,
            (ManagerApplication.user_id == User.id) &
            (ManagerApplication.headquarters_id == headquarters_id) &
            (ManagerApplication.status == ManagerApplication.STATUS_APPROVED) &
            (ManagerApplication.deleted_at.is_(None)),
        )
    if keyword:
        kw = '%' + keyword + '%'
        query = query.filter(
            or_(
                User.nickname.isnot(None) & User.nickname.like(kw),
                User.phone.isnot(None) & User.phone.like(kw),
            )
        )
    users = query.order_by(User.id.desc()).limit(100).all()
    out = []
    for u in users:
        reg_dt = u.created_at or u.updated_at or u.last_login_at
        out.append({
            'id': u.id,
            'nickname': u.nickname,
            'phone': u.phone,
            'avatar_url': u.avatar_url,
            'address': u.address,
            # 注册时间优先使用 created_at；历史数据若为空，则回退到 updated_at / last_login_at，避免前端为空
            'created_at': reg_dt.isoformat() if reg_dt else None,
        })
    return jsonify({'code': 200, 'message': '获取成功', 'data': out}), 200


@user_bp.route('/inspectors/<int:user_id>', methods=['DELETE'])
def delete_inspector(user_id):
    """
    总部删除第三方质检账号（软删除）
    注意：仅将 users.deleted_at 置位，不清理历史申诉记录
    """
    from datetime import datetime
    u = User.query.filter_by(id=user_id, deleted_at=None, role_type=4).first()
    if not u:
        return jsonify({'code': 404, 'message': '第三方账号不存在或已删除'}), 404
    u.deleted_at = datetime.utcnow()
    db.session.commit()
    return jsonify({'code': 200, 'message': '删除成功', 'data': {'id': u.id}}), 200


@user_bp.route('/rating-history', methods=['GET'])
def get_user_rating_history():
    """
    获取用户评级历史
    功能：获取用户的评级变化历史记录
    调用情况：用户查看个人中心评级详情时调用
    参数：通过URL参数传递 user_id
    返回：评级历史列表
    """
    user_id = request.args.get('user_id', type=int)
    
    if not user_id:
        return jsonify({'code': 400, 'message': '用户ID不能为空'}), 400
    
    # TODO: 调用services层：user_service.get_rating_history(user_id)
    # 临时实现：直接操作数据库
    history_list = UserRatingHistory.query.filter_by(user_id=user_id)\
        .order_by(UserRatingHistory.created_at.desc()).all()
    
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': [{
            'id': h.id,
            'old_rating': h.old_rating,
            'new_rating': h.new_rating,
            'change_reason': h.change_reason,
            'created_at': h.created_at.isoformat() if h.created_at else None
        } for h in history_list]
    }), 200

