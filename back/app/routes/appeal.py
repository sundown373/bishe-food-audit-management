"""
申诉相关路由
处理店长申诉、第三方裁决等API接口

函数清单：
1. create_appeal() - 创建申诉（店长）
2. get_appeal_list() - 获取申诉列表
3. get_appeal_detail() - 获取申诉详情
4. handle_appeal() - 处理申诉（第三方质检裁决）
5. hq_confirm_appeal() - 总部确认申诉裁决结果

执行流程：
客户端请求 → 路由函数接收参数 → 参数验证 → 调用services层业务逻辑 → 返回JSON响应

关键耦合点：
- 申诉裁决会影响任务审核结论、消息通知与统计口径
- 详情接口聚合 submission/review/ai 结果，字段变更需同步前端展示
"""

from datetime import datetime
from flask import Blueprint, request, jsonify
from app import db
from app.models import Appeal, TaskSubmission, TaskReview, Store, Task, User

# 创建蓝图，url_prefix='/api/appeals'
appeal_bp = Blueprint('appeal', __name__, url_prefix='/api/appeals')


@appeal_bp.route('', methods=['POST'])
def create_appeal():
    """
    创建申诉接口
    功能：店长对任务提交结果进行申诉
    调用情况：店长认为评价不公时调用
    参数：{
        "task_submission_id": 1,
        "store_id": 1,
        "appealer_id": 3,  # 店长ID
        "appeal_reason": "申诉理由",
        "appeal_evidence": {"images": ["https://..."], "text": "..."},  # JSON格式
        "original_score": 60.5
    }
    返回：创建的申诉信息
    """
    data = request.get_json()
    
    # TODO: 调用services层：appeal_service.create_appeal(data)
    # 临时实现：直接操作数据库
    # 检查该提交是否已有申诉
    existing = Appeal.query.filter_by(
        task_submission_id=data.get('task_submission_id'),
        deleted_at=None
    ).first()
    
    if existing:
        return jsonify({'code': 400, 'message': '该提交已存在申诉'}), 400
    
    new_appeal = Appeal(
        task_submission_id=data.get('task_submission_id'),
        store_id=data.get('store_id'),
        appealer_id=data.get('appealer_id'),
        appeal_reason=data.get('appeal_reason'),
        appeal_evidence=data.get('appeal_evidence'),
        original_score=data.get('original_score'),
        status=Appeal.STATUS_PENDING  # 待处理
    )
    
    db.session.add(new_appeal)
    db.session.commit()
    
    return jsonify({
        'code': 200,
        'message': '申诉提交成功，等待第三方质检处理',
        'data': {
            'id': new_appeal.id,
            'status': new_appeal.status,
            'appealed_at': new_appeal.appealed_at.isoformat() if new_appeal.appealed_at else None
        }
    }), 200


@appeal_bp.route('', methods=['GET'])
def get_appeal_list():
    """
    获取申诉列表接口
    功能：根据条件获取申诉列表
    调用情况：第三方质检查看待处理申诉、店长查看自己的申诉时调用
    参数：URL参数
        - status: 申诉状态（0=待处理, 1=处理中, 2=已裁决-维持原判, 3=已裁决-修改评分, 4=已裁决-撤销评价）
        - appealer_id: 申诉人ID（店长查看自己的申诉）
        - inspector_id: 裁决人ID（第三方查看自己处理的申诉）
    """
    status = request.args.get('status', type=int)
    appealer_id = request.args.get('appealer_id', type=int)
    inspector_id = request.args.get('inspector_id', type=int)
    headquarters_id = request.args.get('headquarters_id', type=int)
    
    # TODO: 调用services层：appeal_service.get_appeal_list(status, appealer_id, inspector_id)
    # 临时实现：直接操作数据库
    query = Appeal.query.filter_by(deleted_at=None)
    
    if status is not None:
        query = query.filter_by(status=status)
    if appealer_id:
        query = query.filter_by(appealer_id=appealer_id)
    if inspector_id:
        query = query.filter_by(inspector_id=inspector_id)
    if headquarters_id:
        # 只保留属于指定总部店铺的申诉
        query = query.join(Store, Store.id == Appeal.store_id)\
                     .filter(Store.headquarters_id == headquarters_id, Store.deleted_at.is_(None))
    
    appeals = query.order_by(Appeal.appealed_at.desc()).limit(50).all()
    
    out = []
    status_text_map = {
        Appeal.STATUS_PENDING: '待处理',
        Appeal.STATUS_PROCESSING: '处理中',
        Appeal.STATUS_MAINTAINED: '维持原判',
        Appeal.STATUS_MODIFIED: '修改评分',
        Appeal.STATUS_REVOKED: '撤销评价',
    }
    # 预取店铺、提交、任务和店长信息
    store_ids = list({a.store_id for a in appeals if a.store_id})
    store_map = {}
    if store_ids:
        stores = Store.query.filter(Store.id.in_(store_ids), Store.deleted_at.is_(None)).all()
        store_map = {s.id: s for s in stores}
    submission_ids = list({a.task_submission_id for a in appeals if a.task_submission_id})
    sub_map = {}
    task_map = {}
    if submission_ids:
        subs = TaskSubmission.query.filter(TaskSubmission.id.in_(submission_ids), TaskSubmission.deleted_at.is_(None)).all()
        sub_map = {s.id: s for s in subs}
        task_ids = list({s.task_id for s in subs if s.task_id})
        if task_ids:
            tasks = Task.query.filter(Task.id.in_(task_ids), Task.deleted_at.is_(None)).all()
            task_map = {t.id: t for t in tasks}
    manager_ids = list({store_map[a.store_id].manager_id for a in appeals
                        if a.store_id and store_map.get(a.store_id) and store_map[a.store_id].manager_id})
    manager_map = {}
    if manager_ids:
        managers = User.query.filter(User.id.in_(manager_ids), User.deleted_at.is_(None)).all()
        manager_map = {m.id: m for m in managers}
    for a in appeals:
        s = store_map.get(a.store_id)
        sub = sub_map.get(a.task_submission_id)
        task = task_map.get(sub.task_id) if sub and sub.task_id else None
        mgr = manager_map.get(s.manager_id) if s and getattr(s, 'manager_id', None) else None
        out.append({
            'id': a.id,
            'task_submission_id': a.task_submission_id,
            'store_id': a.store_id,
            'store_name': s.name if s else None,
            'manager_nickname': mgr.nickname if mgr else None,
            'task_title': task.title if task else None,
            'appealer_id': a.appealer_id,
            'status': a.status,
            'status_text': status_text_map.get(a.status, ''),
            'original_score': float(a.original_score) if a.original_score else None,
            'appealed_at': a.appealed_at.isoformat() if a.appealed_at else None,
        })
    return jsonify({
        'code': 200,
        'message': '获取成功',
        'data': out
    }), 200


@appeal_bp.route('/<int:appeal_id>', methods=['GET'])
def get_appeal_detail(appeal_id: int):
    """
    获取申诉详情接口
    功能：获取单个申诉的详细信息
    调用情况：查看申诉详情时调用
    参数：URL路径中的appeal_id
    返回：申诉详细信息
    """
    # TODO: 调用services层：appeal_service.get_appeal_detail(appeal_id)
    # 临时实现：直接操作数据库
    appeal = Appeal.query.filter_by(id=appeal_id, deleted_at=None).first()
    if not appeal:
        return jsonify({'code': 404, 'message': '申诉不存在'}), 404

    sub = TaskSubmission.query.filter_by(id=appeal.task_submission_id, deleted_at=None).first()
    task = Task.query.filter_by(id=sub.task_id, deleted_at=None).first() if sub and sub.task_id else None
    store = Store.query.filter_by(id=appeal.store_id, deleted_at=None).first()
    manager = store.manager if store and getattr(store, 'manager', None) else None

    # 总部审核记录（type=2）
    hq_review = None
    if sub:
        reviews = TaskReview.query.filter_by(task_submission_id=sub.id, deleted_at=None)\
            .order_by(TaskReview.created_at.asc()).all()
        for r in reviews:
            if r.type == TaskReview.TYPE_HEADQUARTERS:
                hq_review = r
                break

    inspector = User.query.filter_by(id=appeal.inspector_id, deleted_at=None).first() if appeal.inspector_id else None

    data = {
        'id': appeal.id,
        'task_submission_id': appeal.task_submission_id,
        'store_id': appeal.store_id,
        'appealer_id': appeal.appealer_id,
        'inspector_id': appeal.inspector_id,
        'appeal_reason': appeal.appeal_reason,
        'appeal_evidence': appeal.appeal_evidence,
        'status': appeal.status,
        'original_score': float(appeal.original_score) if appeal.original_score else None,
        'adjusted_score': float(appeal.adjusted_score) if appeal.adjusted_score else None,
        'verdict': appeal.verdict,
        'review_materials': getattr(appeal, 'review_materials', None),
        'hq_decision': getattr(appeal, 'hq_decision', None),
        'hq_confirmed_at': appeal.hq_confirmed_at.isoformat() if appeal.hq_confirmed_at else None,
        'appealed_at': appeal.appealed_at.isoformat() if appeal.appealed_at else None,
        'verdict_at': appeal.verdict_at.isoformat() if appeal.verdict_at else None,
    }
    # 任务信息
    if task and store:
        data.update({
            'task_title': task.title,
            'store_name': store.name,
        })
    # 店长
    if manager:
        data['manager_nickname'] = manager.nickname
    # 暗访提交信息
    if sub:
        # 暗访材料与测评 + AI 点评（供总部端“AI 点评”使用）
        data.update({
            'submission_image_urls': getattr(sub, 'image_urls', None),
            'submission_video_urls': getattr(sub, 'video_urls', None),
            'user_comment': getattr(sub, 'user_comment', None),
            'rating_overall': float(sub.rating_overall) if getattr(sub, 'rating_overall', None) is not None else None,
            'ai_score': float(sub.ai_score) if sub.ai_score is not None else None,
            'ai_analysis_summary': sub.ai_analysis_summary,
        })
        # 细项评分转为可读文本（避免前端显示 [object Object]）
        rating_detail = getattr(sub, 'rating_detail', None)
        if isinstance(rating_detail, dict):
            rows = []
            for k, v in rating_detail.items():
                try:
                    label = k
                    score = None
                    if isinstance(v, dict):
                        score = v.get('score')
                        label = v.get('label', k)
                    else:
                        score = v
                    if score is not None:
                        rows.append(f'{label}:{score}')
                except Exception:
                    continue
            data['rating_detail_text'] = '，'.join(rows) if rows else None
        else:
            data['rating_detail_text'] = None
        # AI 分析详细维度（供前端循环展示）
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
        data['ai_dimensions'] = ai_dimensions
    # 总部审核内容
    if hq_review:
        data['hq_review'] = {
            'content': hq_review.content,
            'rectification_standard': hq_review.rectification_standard,
            'review_status': hq_review.review_status,
            'created_at': hq_review.created_at.isoformat() if hq_review.created_at else None,
        }
    else:
        data['hq_review'] = None
    # 第三方处理者
    if inspector:
        data['inspector_info'] = {
            'id': inspector.id,
            'nickname': inspector.nickname,
            'phone': inspector.phone,
        }
    else:
        data['inspector_info'] = None

    return jsonify({'code': 200, 'message': '获取成功', 'data': data}), 200


@appeal_bp.route('/<int:appeal_id>/handle', methods=['POST'])
def handle_appeal():
    """
    处理申诉接口（第三方质检裁决）
    功能：第三方质检对申诉进行裁决
    调用情况：第三方质检处理申诉时调用
    参数：{
        "inspector_id": 4,  # 第三方质检ID
        "status": 2,  # 2=维持原判, 3=修改评分, 4=撤销评价
        "verdict": "裁决说明",
        "adjusted_score": 75.5  # 如果修改评分，需要提供新评分
    }
    返回：裁决结果
    """
    appeal_id = request.view_args['appeal_id']
    data = request.get_json()
    
    # TODO: 调用services层：appeal_service.handle_appeal(appeal_id, data)
    # 临时实现：直接操作数据库
    appeal = Appeal.query.filter_by(id=appeal_id, deleted_at=None).first()
    
    if not appeal:
        return jsonify({'code': 404, 'message': '申诉不存在'}), 404
    
    if appeal.status != Appeal.STATUS_PENDING:
        return jsonify({'code': 400, 'message': '申诉已处理，无法重复处理'}), 400

    status_val = data.get('status')
    if status_val not in (Appeal.STATUS_MAINTAINED, Appeal.STATUS_MODIFIED, Appeal.STATUS_REVOKED):
        return jsonify({'code': 400, 'message': 'status 须为 2(维持原判)、3(修改评分)、4(撤销评价)'}), 400

    appeal.inspector_id = data.get('inspector_id')
    appeal.status = status_val
    appeal.verdict = data.get('verdict')
    if data.get('review_materials') is not None:
        appeal.review_materials = data.get('review_materials')
    appeal.verdict_at = datetime.utcnow()

    if status_val == Appeal.STATUS_MODIFIED:
        appeal.adjusted_score = data.get('adjusted_score')

    status_labels = {Appeal.STATUS_MAINTAINED: '维持原判', Appeal.STATUS_MODIFIED: '修改评分', Appeal.STATUS_REVOKED: '撤销评价'}
    from app.routes.notification import create_manager_notification
    create_manager_notification(
        appeal.appealer_id, 'appeal_result',
        '您的申诉已裁决',
        '申诉已处理：%s。%s' % (status_labels.get(status_val, '已处理'), (data.get('verdict') or '')[:100]),
        store_id=appeal.store_id, appeal_id=appeal.id
    )
    db.session.commit()

    return jsonify({
        'code': 200,
        'message': '申诉处理成功',
        'data': {
            'id': appeal.id,
            'status': appeal.status,
            'verdict': appeal.verdict,
            'verdict_at': appeal.verdict_at.isoformat() if appeal.verdict_at else None
        }
    }), 200


@appeal_bp.route('/<int:appeal_id>/hq-confirm', methods=['POST'])
def hq_confirm_appeal(appeal_id):
    """
    总部对申诉结果进行确认（第三方裁决后）
    参数：{ "hq_user_id": 总部用户ID, "decision": "cancel_rectify"|"uphold_rectify" }
    cancel_rectify：取消整改，本次整改作废，店铺恢复正常；
    uphold_rectify：维持整改，店长需再次提交整改材料。
    """
    data = request.get_json() or {}
    try:
        hq_user_id = int(data.get('hq_user_id')) if data.get('hq_user_id') is not None else None
    except (TypeError, ValueError):
        hq_user_id = None
    decision = (data.get('decision') or '').strip().lower()
    if not hq_user_id or decision not in ('cancel_rectify', 'uphold_rectify'):
        return jsonify({'code': 400, 'message': 'hq_user_id、decision(cancel_rectify/uphold_rectify) 必填'}), 400
    appeal = Appeal.query.filter_by(id=appeal_id, deleted_at=None).first()
    if not appeal:
        return jsonify({'code': 404, 'message': '申诉不存在'}), 404
    store = Store.query.filter_by(id=appeal.store_id, deleted_at=None).first()
    if not store or int(store.headquarters_id) != int(hq_user_id):
        return jsonify({'code': 403, 'message': '仅该店铺所属总部可确认'}), 403
    # 总部可以在第三方未裁决时直接确认，此时视为终局结果，并更新申诉状态，取消第三方本次处理任务
    appeal.hq_decision = decision
    appeal.hq_confirmed_at = datetime.utcnow()
    if decision == 'cancel_rectify':
        # 撤销整改：视为“撤销评价/无需整改”
        appeal.status = Appeal.STATUS_REVOKED
    if decision == 'cancel_rectify':
        sub = TaskSubmission.query.filter_by(id=appeal.task_submission_id, deleted_at=None).first()
        if sub:
            hq_reviews = TaskReview.query.filter_by(
                task_submission_id=sub.id,
                type=TaskReview.TYPE_HEADQUARTERS,
                review_status=TaskReview.STATUS_NEED_MODIFY,
                deleted_at=None
            ).filter(TaskReview.cancelled_at.is_(None)).all()
            for r in hq_reviews:
                r.cancelled_at = datetime.utcnow()
        store.status = Store.STATUS_NORMAL
        if store.manager_id:
            from app.routes.notification import create_manager_notification
            create_manager_notification(
                store.manager_id, 'appeal_result',
                '申诉已确认：取消整改',
                '经总部确认，本次整改已取消，店铺「%s」状态已恢复正常。' % (store.name or ''),
                store_id=store.id, appeal_id=appeal.id
            )
    else:
        # 维持整改：视为“维持原判”
        appeal.status = Appeal.STATUS_MAINTAINED
        if store.manager_id:
            from app.routes.notification import create_manager_notification
            create_manager_notification(
                store.manager_id, 'rectify',
                '申诉已确认：维持整改',
                '经总部确认维持整改决定，请为店铺「%s」再次提交整改材料。' % (store.name or ''),
                store_id=store.id, task_submission_id=appeal.task_submission_id
            )
    db.session.commit()
    return jsonify({
        'code': 200,
        'message': '取消整改，店铺已恢复' if decision == 'cancel_rectify' else '维持整改，已通知店长重新提交',
        'data': {
            'appeal_id': appeal.id,
            'hq_decision': appeal.hq_decision,
            'hq_confirmed_at': appeal.hq_confirmed_at.isoformat() if appeal.hq_confirmed_at else None,
            'store_status': store.status,
        }
    }), 200

