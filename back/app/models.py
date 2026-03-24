"""
数据库模型定义文件
功能：使用Flask-SQLAlchemy ORM映射数据库表，定义所有数据模型类和表关系

Flask-SQLAlchemy ORM映射说明：
1. 继承db.Model：所有模型类继承自db.Model（如class User(db.Model)），这会将类映射为数据库表
2. __tablename__：指定对应的数据库表名（如__tablename__ = 'users'）
3. db.Column：定义表字段，自动映射为数据库列（如id = db.Column(...)）
4. db.ForeignKey：定义外键关系（如user_id = db.Column(..., db.ForeignKey('users.id'))）
5. db.relationship：定义表之间的关联关系，用于ORM查询（如stores = db.relationship('Store', ...)）
6. 使用方式：在services层通过db.session.query(Model)或Model.query进行数据库操作，无需写SQL

模型列表（共12个）：
1. User - 用户表（四级角色统一管理）
2. UserRatingHistory - 用户评级历史表
3. Store - 店铺表
4. Task - 暗访任务表
5. TaskAcceptance - 任务接单表
6. TaskSubmission - 暗访任务提交表
7. TaskReview - 暗访反馈表/任务审核表（方案A，用type字段区分）
8. Feedback - 自发点评表
9. Coupon - 优惠券表
10. TaskNotification - 任务推送记录表
11. Appeal - 申诉表
12. ResilienceIndex - 服务韧性指数表

执行流程：
1. 应用启动时，Flask-SQLAlchemy读取所有继承db.Model的类
2. 根据__tablename__和字段定义，自动映射到对应的数据库表
3. 如果表不存在，可以通过db.create_all()创建（但本项目使用database.sql建表）
4. 在业务代码中，通过模型类进行数据库操作：
   - 查询：User.query.filter_by(role_type=1).all()
   - 创建：user = User(wechat_openid='xxx', ...); db.session.add(user); db.session.commit()
   - 更新：user.rating = 5; db.session.commit()
   - 删除：db.session.delete(user); db.session.commit()
"""

from app import db
from datetime import datetime
from decimal import Decimal

class User(db.Model):
    """
    用户表模型
    功能：统一管理四级角色（总部、用户/匿名众测员、店长、第三方质检）
    调用情况：被Store、Task、TaskAcceptance等模型通过外键关联
    """
    __tablename__ = 'users'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='用户ID')
    wechat_openid = db.Column(db.String(100), unique=True, nullable=False, comment='微信openid（登录凭证）')
    role_type = db.Column(db.SmallInteger, nullable=False, default=2, comment='角色类型：1=总部, 2=用户/匿名众测员, 3=店长, 4=第三方质检')
    nickname = db.Column(db.String(50), comment='昵称（匿名显示用）')
    phone = db.Column(db.String(20), comment='手机号')
    avatar_url = db.Column(db.String(500), comment='头像URL')
    address = db.Column(db.String(255), comment='常驻地址/所在地区（店长填写便于总部指派参考）')
    rating = db.Column(db.SmallInteger, nullable=False, default=3, comment='用户评级：1-5星，默认3星，影响任务推送权重')
    status = db.Column(db.SmallInteger, nullable=False, default=1, comment='状态：0=禁用, 1=正常')
    last_login_at = db.Column(db.DateTime, comment='最后登录时间')
    last_latitude = db.Column(db.Numeric(10, 7), comment='最后上报纬度')
    last_longitude = db.Column(db.Numeric(10, 7), comment='最后上报经度')
    last_location_at = db.Column(db.DateTime, comment='最后位置更新时间')
    max_accept_distance = db.Column(db.Integer, comment='最大接受任务距离(米)，NULL表示使用默认')
    deleted_at = db.Column(db.DateTime, comment='软删除时间（NULL表示未删除）')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 作为总部：管理的店铺列表
    stores = db.relationship('Store', foreign_keys='Store.headquarters_id', backref='headquarters', lazy=True)
    # 作为总部：发布的任务列表
    published_tasks = db.relationship('Task', foreign_keys='Task.headquarters_id', backref='publisher', lazy=True)
    # 作为店长：管理的店铺
    managed_stores = db.relationship('Store', foreign_keys='Store.manager_id', backref='manager', lazy=True)
    # 作为用户：接单记录
    task_acceptances = db.relationship('TaskAcceptance', backref='user', lazy=True)
    # 作为用户：任务提交记录
    task_submissions = db.relationship('TaskSubmission', backref='submitter', lazy=True)
    # 评级历史记录
    rating_history = db.relationship('UserRatingHistory', backref='user', lazy=True)
    # 用户画像（匿名众测员专用，一对一）
    profile = db.relationship('UserProfile', uselist=False, backref='user', lazy=True)
    # 用户贡献度汇总（匿名众测员专用）
    impact_score = db.relationship('UserImpactScore', uselist=False, backref='user', lazy=True)
    
    def __repr__(self):
        return f'<User {self.id}: {self.nickname or "未命名"}>'


class UserProfile(db.Model):
    """
    用户画像表模型
    功能：神秘顾客的画像与行为汇总（实名、年龄段、职业、任务统计、偏好、可用性等）
    """
    __tablename__ = 'user_profile'
    
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    identity_verified = db.Column(db.SmallInteger, nullable=False, default=0, comment='是否实名认证')
    age_range = db.Column(db.String(20), comment='年龄段')
    occupation = db.Column(db.String(50), comment='职业')
    foodie_level = db.Column(db.SmallInteger, comment='吃货等级')
    verified_store_types = db.Column(db.JSON, comment='认证可检查的门店类型')
    current_latitude = db.Column(db.Numeric(10, 7), comment='当前纬度')
    current_longitude = db.Column(db.Numeric(10, 7), comment='当前经度')
    work_latitude = db.Column(db.Numeric(10, 7), comment='工作地纬度')
    work_longitude = db.Column(db.Numeric(10, 7), comment='工作地经度')
    home_latitude = db.Column(db.Numeric(10, 7), comment='家庭纬度')
    home_longitude = db.Column(db.Numeric(10, 7), comment='家庭经度')
    frequent_business_districts = db.Column(db.JSON, comment='常驻商圈')
    last_activity_at = db.Column(db.DateTime, comment='最后活跃时间')
    tasks_today = db.Column(db.Integer, nullable=False, default=0, comment='今日已接任务数')
    tasks_week = db.Column(db.Integer, nullable=False, default=0, comment='本周已接任务数')
    tasks_total = db.Column(db.Integer, nullable=False, default=0, comment='累计接单数')
    tasks_completed = db.Column(db.Integer, nullable=False, default=0, comment='累计完成数')
    tasks_pushed = db.Column(db.Integer, nullable=False, default=0, comment='累计被推送任务数')
    sum_completion_minutes = db.Column(db.BigInteger, comment='完成时长累计(分钟)')
    count_completion_tasks = db.Column(db.Integer, nullable=False, default=0)
    sum_response_minutes = db.Column(db.BigInteger, comment='响应时长累计(分钟)')
    count_response_events = db.Column(db.Integer, nullable=False, default=0)
    acceptance_rate = db.Column(db.Numeric(5, 4), comment='任务接受率')
    completion_rate = db.Column(db.Numeric(5, 4), comment='任务完成率')
    avg_completion_minutes = db.Column(db.Integer, comment='平均完成时长(分钟)')
    avg_response_minutes = db.Column(db.Integer, comment='平均响应时长(分钟)')
    ai_score_sum = db.Column(db.Numeric(12, 2), comment='AI评分累计')
    ai_score_count = db.Column(db.Integer, nullable=False, default=0)
    current_rating = db.Column(db.SmallInteger, comment='当前评级(冗余)')
    rating_trend = db.Column(db.String(10), comment='up/stable/down')
    avg_ai_score = db.Column(db.Numeric(5, 2), comment='平均AI评分')
    preferred_time_slots = db.Column(db.JSON, comment='偏好时段')
    preferred_price_ranges = db.Column(db.JSON, comment='偏好价格带')
    cuisine_preferences = db.Column(db.JSON, comment='菜系偏好')
    available_now = db.Column(db.SmallInteger, nullable=False, default=0, comment='当前是否可接单')
    available_until = db.Column(db.DateTime, comment='可接单截止时间')
    max_task_distance = db.Column(db.Integer, comment='最大接单距离(米)')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def __repr__(self):
        return f'<UserProfile user_id={self.user_id}>'


class UserImpactScore(db.Model):
    """
    用户贡献度汇总表模型
    功能：匿名众测员发现问题数、整改数、影响力排名等
    """
    __tablename__ = 'user_impact_score'
    
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    issues_identified = db.Column(db.Integer, nullable=False, default=0, comment='发现问题总数')
    issues_fixed = db.Column(db.Integer, nullable=False, default=0, comment='已整改问题数')
    high_severity_issues = db.Column(db.Integer, nullable=False, default=0, comment='高严重性问题数')
    sum_fix_time_hours = db.Column(db.Numeric(12, 2), comment='整改时长累计(小时)')
    count_fix_events = db.Column(db.Integer, nullable=False, default=0)
    store_fix_rate = db.Column(db.Numeric(5, 4), comment='门店整改率')
    avg_fix_time = db.Column(db.Numeric(10, 2), comment='平均整改时长')
    impact_ranking = db.Column(db.Integer, comment='影响力排名')
    monthly_score = db.Column(db.JSON, comment='每月服务韧性指数贡献')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def __repr__(self):
        return f'<UserImpactScore user_id={self.user_id}>'


class UserTaskQualityLog(db.Model):
    """
    用户任务质量日志表模型
    功能：记录每次任务提交的质量分，用于按累计行为自动调整用户评级（方案B）
    调用情况：在 TaskSubmission 生成并计算 task_quality_score 后写入一条日志
    """
    __tablename__ = 'user_task_quality_log'

    id = db.Column(db.BigInteger, primary_key=True, comment='日志ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='用户ID')
    task_submission_id = db.Column(db.BigInteger, db.ForeignKey('task_submissions.id', ondelete='CASCADE'), nullable=False, comment='任务提交ID')
    task_quality_score = db.Column(db.Numeric(5, 2), nullable=False, comment='本次任务质量分（0-100）')
    quality_level = db.Column(db.String(20), comment='质量等级：high/medium/low 等，用于快速筛选')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='记录时间')

    user = db.relationship('User', backref='task_quality_logs', lazy=True)

    def __repr__(self):
        return f'<UserTaskQualityLog {self.id}: User {self.user_id} Submission {self.task_submission_id} Score {self.task_quality_score}>'

class UserRatingHistory(db.Model):
    """
    用户评级历史表模型
    功能：记录用户评级变化历史，用于追踪用户质量变化和数据分析
    调用情况：由User模型通过relationship关联，在用户评级变更时自动记录
    """
    __tablename__ = 'user_rating_history'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='历史记录ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='用户ID')
    old_rating = db.Column(db.SmallInteger, comment='旧评级（1-5星）')
    new_rating = db.Column(db.SmallInteger, nullable=False, comment='新评级（1-5星）')
    change_reason = db.Column(db.String(255), comment='变更原因（完成任务/任务质量差等）')
    related_task_id = db.Column(db.BigInteger, comment='关联任务ID（如果是因任务改变评级）')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='变更时间')
    
    def __repr__(self):
        return f'<UserRatingHistory {self.id}: User {self.user_id} {self.old_rating}->{self.new_rating}>'


class Store(db.Model):
    """
    店铺表模型
    功能：存储店铺信息，由总部手动注册
    调用情况：被Task模型通过外键关联，被Feedbacks、Appeals等模型引用
    """
    __tablename__ = 'stores'
    # 店铺状态常量
    STATUS_CLOSED = 0       # 关闭
    STATUS_NORMAL = 1      # 正常
    STATUS_SUSPENDED = 2   # 停业（停业整改）
    STATUS_OPERATING_RECTIFY = 3  # 营业整改

    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='店铺ID')
    name = db.Column(db.String(100), nullable=False, comment='店铺名称')
    address = db.Column(db.String(255), nullable=False, comment='地址')
    detail_address = db.Column(db.String(500), comment='详细地址')
    latitude = db.Column(db.Numeric(10, 7), nullable=False, comment='纬度（LBS定位）')
    longitude = db.Column(db.Numeric(10, 7), nullable=False, comment='经度（LBS定位）')
    headquarters_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False, comment='所属总部ID')
    manager_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='SET NULL'), comment='店长ID（可为NULL）')
    status = db.Column(db.SmallInteger, nullable=False, default=1, comment='店铺状态：0=关闭, 1=正常, 2=停业, 3=营业整改')
    phone = db.Column(db.String(20), comment='店铺电话')
    description = db.Column(db.Text, comment='店铺描述')
    business_hours = db.Column(db.String(255), comment='营业时间段，如 09:00-22:00')
    cuisine = db.Column(db.JSON, comment='菜系/口味列表，如 ["川菜","粤菜","赣菜","偏辣"]')
    signature_dishes = db.Column(db.JSON, comment='特色菜列表，如 ["宫保鸡丁","鱼香肉丝"]')
    image_urls = db.Column(db.JSON, comment='店铺图片URL列表，如 ["url1","url2"]')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 该店铺的任务列表
    tasks = db.relationship('Task', backref='store', lazy=True)
    
    def __repr__(self):
        return f'<Store {self.id}: {self.name}>'


class ManagerApplication(db.Model):
    """
    店长申请表模型
    功能：用户申请成为某总部的店长，总部审批通过后可将麾下店铺指派给该店长
    调用情况：总部「店长」页管理申请；指派店铺时仅能选已通过申请的用户
    """
    __tablename__ = 'manager_applications'
    STATUS_PENDING = 0
    STATUS_APPROVED = 1
    STATUS_REJECTED = 2

    id = db.Column(db.BigInteger, primary_key=True, comment='申请ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='申请人用户ID')
    headquarters_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='申请加入的总部ID')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='状态：0=待审批, 1=已通过, 2=已拒绝')
    remark = db.Column(db.String(500), comment='申请备注')
    review_remark = db.Column(db.String(500), comment='审批备注')
    reviewer_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='SET NULL'), comment='审批人ID')
    reviewed_at = db.Column(db.DateTime, comment='审批时间')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='申请时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')

    applicant = db.relationship('User', foreign_keys=[user_id], lazy=True)
    headquarters = db.relationship('User', foreign_keys=[headquarters_id], lazy=True)
    reviewer = db.relationship('User', foreign_keys=[reviewer_id], lazy=True)

    def __repr__(self):
        return f'<ManagerApplication {self.id}: User {self.user_id} -> HQ {self.headquarters_id} ({self.status})>'


class Task(db.Model):
    """
    暗访任务表模型
    功能：总部发布的暗访任务，包含任务信息、LBS定位、奖励等
    调用情况：被TaskAcceptance、TaskSubmission、TaskNotification等模型通过外键关联
    """
    __tablename__ = 'tasks'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='任务ID')
    title = db.Column(db.String(200), nullable=False, comment='任务标题')
    description = db.Column(db.Text, comment='任务描述/要求')
    store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='RESTRICT'), nullable=False, comment='关联店铺ID')
    headquarters_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False, comment='发布总部ID')
    latitude = db.Column(db.Numeric(10, 7), nullable=False, comment='任务地点纬度（用于LBS推送）')
    longitude = db.Column(db.Numeric(10, 7), nullable=False, comment='任务地点经度')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='任务状态：0=待接单, 1=进行中, 2=已完成, 3=已取消')
    deadline = db.Column(db.DateTime, comment='任务截止时间')
    min_rating_required = db.Column(db.SmallInteger, nullable=False, default=4, comment='最低用户评级要求（默认4，只推送给4星以上用户）')
    reward_amount = db.Column(db.Numeric(10, 2), default=Decimal('0.00'), comment='任务奖励金额（优惠券金额，元）')
    max_acceptances = db.Column(db.Integer, comment='最大接单人数，NULL或0表示不限制')
    accepting_stopped = db.Column(db.SmallInteger, nullable=False, default=0, comment='是否已停止接单：0=否，1=是')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='发布时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 该任务的接单记录列表
    acceptances = db.relationship('TaskAcceptance', backref='task', lazy=True)
    # 该任务的提交记录列表
    submissions = db.relationship('TaskSubmission', backref='task', lazy=True)
    
    def __repr__(self):
        return f'<Task {self.id}: {self.title}>'


class TaskAcceptance(db.Model):
    """
    任务接单表模型
    功能：记录用户接单信息，管理任务接单流程（方案3）
    调用情况：被TaskSubmission模型通过外键关联，记录哪个用户接了哪个任务
    """
    __tablename__ = 'task_acceptance'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='接单记录ID')
    task_id = db.Column(db.BigInteger, db.ForeignKey('tasks.id', ondelete='CASCADE'), nullable=False, comment='任务ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='接单用户ID')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='接单状态：0=已接单, 1=已完成, 2=已取消, 3=超时')
    accepted_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='接单时间')
    completed_at = db.Column(db.DateTime, comment='完成时间')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 该接单记录对应的提交记录（一个接单对应一个提交）
    submission = db.relationship('TaskSubmission', backref='acceptance', uselist=False, lazy=True)
    
    # 唯一约束：一个用户对一个任务只能接一次
    __table_args__ = (db.UniqueConstraint('task_id', 'user_id', name='uk_task_user'),)
    
    def __repr__(self):
        return f'<TaskAcceptance {self.id}: Task {self.task_id} by User {self.user_id}>'


class TaskSubmission(db.Model):
    """
    暗访任务提交表模型
    功能：记录用户完成暗访任务后提交的多媒体材料、问卷打分结果及AI分析结果
    调用情况：被TaskReview、Appeal等模型通过外键关联，是审核流程的起点
    """
    __tablename__ = 'task_submissions'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='提交记录ID')
    task_id = db.Column(db.BigInteger, db.ForeignKey('tasks.id', ondelete='CASCADE'), nullable=False, comment='任务ID')
    task_acceptance_id = db.Column(db.BigInteger, db.ForeignKey('task_acceptance.id', ondelete='CASCADE'), nullable=False, comment='接单记录ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='提交用户ID')
    audio_url = db.Column(db.String(500), comment='音频文件URL（可选，保留兼容录音提交方案）')
    video_url = db.Column(db.String(500), comment='单个视频文件URL（可选，早期方案字段）')
    file_size = db.Column(db.BigInteger, comment='主文件大小（字节，可选）')
    duration = db.Column(db.Integer, comment='主音视频时长（秒，可选）')
    original_filename = db.Column(db.String(255), comment='主文件原始文件名（可选）')
    image_urls = db.Column(db.JSON, comment='用户上传图片URL列表（JSON数组）')
    video_urls = db.Column(db.JSON, comment='用户上传视频URL列表（JSON数组，多视频）')
    user_comment = db.Column(db.Text, comment='用户主观文字点评（问卷后的开放式填空）')
    rating_overall = db.Column(db.Numeric(3, 2), comment='用户整体评分（1-5星，可含小数）')
    rating_detail = db.Column(db.JSON, comment='问卷评分明细（多维度+小项的星级结果，JSON）')
    ai_analysis_summary = db.Column(db.Text, comment='AI综合分析总括（对应材料二概览）')
    ai_analysis_detail = db.Column(db.JSON, comment='AI分析详细与结构化结果（JSON，含材料二细项）')
    ai_score = db.Column(db.Numeric(5, 2), comment='AI评分（0-100分，可选）')
    task_quality_score = db.Column(db.Numeric(5, 2), comment='本次任务完成质量分（0-100，结合AI一致性与素材充分度）')
    task_quality_detail = db.Column(db.JSON, comment='任务质量明细（JSON，记录人机差异、素材情况等供复审使用）')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='审核状态：0=待审核, 1=已审核, 2=已驳回')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='提交时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 该提交的审核记录列表（可能有多个审核环节）
    reviews = db.relationship('TaskReview', backref='submission', lazy=True)
    # 该提交的申诉记录（可能有0或1个）
    appeal = db.relationship('Appeal', backref='submission', uselist=False, lazy=True)
    
    def __repr__(self):
        return f'<TaskSubmission {self.id}: Task {self.task_id} by User {self.user_id}>'


class TaskReview(db.Model):
    """
    暗访反馈表/任务审核表模型（方案A，用type字段区分）
    功能：记录完整的审核流程链（AI分析、总部审核、店长整改、第三方裁决）
    调用情况：被TaskSubmission模型通过relationship关联，记录一个提交的所有审核环节
    """
    __tablename__ = 'task_reviews'
    
    # 反馈类型常量
    TYPE_AI_ANALYSIS = 1  # 暗访者提交/AI分析
    TYPE_HEADQUARTERS = 2  # 总部审核
    TYPE_MANAGER_RECTIFICATION = 3  # 店长整改
    TYPE_THIRD_PARTY = 4  # 第三方裁决
    
    # 审核状态常量
    STATUS_PENDING = 0  # 待审核
    STATUS_APPROVED = 1  # 已通过
    STATUS_NEED_MODIFY = 2  # 需修改
    STATUS_REJECTED = 3  # 已驳回
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='审核记录ID')
    task_submission_id = db.Column(db.BigInteger, db.ForeignKey('task_submissions.id', ondelete='CASCADE'), nullable=False, comment='任务提交ID')
    type = db.Column(db.SmallInteger, nullable=False, comment='反馈类型：1=暗访者提交/AI分析, 2=总部审核, 3=店长整改, 4=第三方裁决')
    reviewer_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False, comment='审核人ID（根据type对应不同角色）')
    content = db.Column(db.Text, comment='反馈内容/评语')
    rectification_standard = db.Column(db.Text, comment='整改标准（总部审核时填写）')
    before_photo_urls = db.Column(db.JSON, comment='整改前照片URLs（JSON数组，店长整改时使用）')
    after_photo_urls = db.Column(db.JSON, comment='整改后照片URLs（JSON数组，店长整改时使用）')
    is_within_72h = db.Column(db.Boolean, comment='是否在72小时内完成整改（店长整改时使用）')
    review_status = db.Column(db.SmallInteger, nullable=False, default=0, comment='审核状态：0=待审核, 1=已通过, 2=需修改, 3=已驳回')
    score = db.Column(db.Numeric(5, 2), comment='评分（如果修改评分，存储新评分）')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    # 闭环字段（database_user_profile 增量 DDL）
    issue_category = db.Column(db.String(50), comment='问题类别(服务/卫生/出品等)')
    issue_severity = db.Column(db.SmallInteger, comment='严重程度1-5')
    store_response_time = db.Column(db.Integer, comment='门店响应时间(小时)')
    fix_quality_score = db.Column(db.Numeric(5, 2), comment='整改质量评分')
    cancelled_at = db.Column(db.DateTime, comment='撤销时间；总部在申诉后决定取消整改时设置，该条需整改不再计入统计')
    
    # 关系定义
    # 审核人（根据type可能是总部、店长或第三方）
    reviewer = db.relationship('User', foreign_keys=[reviewer_id], backref='reviews', lazy=True)
    
    def __repr__(self):
        return f'<TaskReview {self.id}: Type {self.type} for Submission {self.task_submission_id}>'


class Feedback(db.Model):
    """
    自发点评表模型
    功能：用户自发反馈，非任务性质（可包含对店铺、菜品的评价）
    调用情况：由用户主动创建，不关联任务，用于收集用户对店铺的日常反馈
    """
    __tablename__ = 'feedbacks'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='点评ID')
    store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='CASCADE'), nullable=False, comment='关联店铺ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='评价用户ID')
    content = db.Column(db.Text, nullable=False, comment='点评内容（可包含对某菜品的评价）')
    product_name = db.Column(db.String(100), comment='菜品名称（可选，如果评价具体菜品）')
    image_urls = db.Column(db.JSON, comment='图片URLs（JSON数组，可选）')
    video_url = db.Column(db.String(500), comment='视频URL（可选）')
    rating = db.Column(db.SmallInteger, nullable=False, comment='用户自主评分（1-5星）')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='点评时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 被评价的店铺
    store = db.relationship('Store', backref='feedbacks', lazy=True)
    # 评价用户
    user = db.relationship('User', backref='feedbacks', lazy=True)
    
    def __repr__(self):
        return f'<Feedback {self.id}: Store {self.store_id} by User {self.user_id}>'


class Coupon(db.Model):
    """
    优惠券表模型
    功能：奖励机制，用户完成任务获得的优惠券/代金券
    调用情况：由系统在用户完成任务时自动创建，用户可以在店铺消费时使用
    """
    __tablename__ = 'coupons'
    
    # 优惠券类型常量
    TYPE_DISCOUNT = 1  # 优惠券/折扣
    TYPE_CASH = 2  # 代金券/现金
    
    # 使用状态常量
    STATUS_UNUSED = 0  # 未使用
    STATUS_USED = 1  # 已使用
    STATUS_EXPIRED = 2  # 已过期
    
    # 获得方式常量
    SOURCE_TASK = 1  # 完成任务
    SOURCE_SYSTEM = 2  # 系统赠送
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='优惠券ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='用户ID')
    code = db.Column(db.String(50), unique=True, nullable=False, comment='优惠券码（唯一）')
    type = db.Column(db.SmallInteger, nullable=False, comment='优惠券类型：1=优惠券/折扣, 2=代金券/现金')
    discount = db.Column(db.Numeric(3, 2), comment='折扣（0.00-1.00，type=1时使用）')
    amount = db.Column(db.Numeric(10, 2), comment='金额（元，type=2时使用）')
    min_order_amount = db.Column(db.Numeric(10, 2), default=Decimal('0.00'), comment='最低消费金额（使用条件）')
    valid_from = db.Column(db.DateTime, nullable=False, comment='有效期开始时间')
    valid_until = db.Column(db.DateTime, nullable=False, comment='有效期结束时间')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='使用状态：0=未使用, 1=已使用, 2=已过期')
    used_at = db.Column(db.DateTime, comment='使用时间')
    used_store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='SET NULL'), comment='使用店铺ID')
    source = db.Column(db.SmallInteger, nullable=False, default=1, comment='获得方式：1=完成任务, 2=系统赠送')
    related_task_id = db.Column(db.BigInteger, comment='关联任务ID（如果是完成任务获得）')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='获得时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 拥有优惠券的用户
    user = db.relationship('User', backref='coupons', lazy=True)
    # 使用优惠券的店铺
    used_store = db.relationship('Store', foreign_keys=[used_store_id], backref='used_coupons', lazy=True)
    
    def __repr__(self):
        return f'<Coupon {self.id}: Code {self.code} for User {self.user_id}>'


class TaskNotification(db.Model):
    """
    任务推送记录表模型
    功能：记录系统向哪些用户推送了哪些任务，用于优化推送逻辑
    调用情况：由LBS推送服务创建，记录推送历史，用于分析推送效果和优化策略
    """
    __tablename__ = 'task_notifications'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='推送记录ID')
    task_id = db.Column(db.BigInteger, db.ForeignKey('tasks.id', ondelete='CASCADE'), nullable=False, comment='任务ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, comment='被推送用户ID')
    push_time = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='推送时间')
    distance = db.Column(db.Numeric(8, 2), comment='用户与任务的距离（公里，用于推送策略优化）')
    is_read = db.Column(db.Boolean, nullable=False, default=False, comment='是否已查看：0=未查看, 1=已查看')
    is_accepted = db.Column(db.Boolean, nullable=False, default=False, comment='是否接单：0=未接单, 1=已接单')
    read_at = db.Column(db.DateTime, comment='查看时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 被推送的任务
    task = db.relationship('Task', backref='notifications', lazy=True)
    # 被推送的用户
    user = db.relationship('User', backref='notifications', lazy=True)
    
    def __repr__(self):
        return f'<TaskNotification {self.id}: Task {self.task_id} to User {self.user_id}>'


class Appeal(db.Model):
    """
    申诉表模型
    功能：记录店长申诉和第三方质检的公平裁决
    调用情况：由店长创建申诉，由第三方质检处理裁决，关联TaskSubmission
    """
    __tablename__ = 'appeals'
    
    # 申诉状态常量
    STATUS_PENDING = 0  # 待处理
    STATUS_PROCESSING = 1  # 处理中
    STATUS_MAINTAINED = 2  # 已裁决-维持原判
    STATUS_MODIFIED = 3  # 已裁决-修改评分
    STATUS_REVOKED = 4  # 已裁决-撤销评价
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='申诉ID')
    task_submission_id = db.Column(db.BigInteger, db.ForeignKey('task_submissions.id', ondelete='CASCADE'), nullable=False, comment='任务提交ID')
    store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='CASCADE'), nullable=False, comment='店铺ID')
    appealer_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False, comment='申诉店长ID')
    inspector_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='SET NULL'), comment='裁决第三方质检ID（可为NULL）')
    appeal_reason = db.Column(db.Text, nullable=False, comment='申诉理由')
    appeal_evidence = db.Column(db.JSON, comment='申诉证据（JSON，可包含图片URLs）')
    status = db.Column(db.SmallInteger, nullable=False, default=0, comment='申诉状态：0=待处理, 1=处理中, 2=已裁决-维持原判, 3=已裁决-修改评分, 4=已裁决-撤销评价')
    original_score = db.Column(db.Numeric(5, 2), comment='原始评分（申诉时的评分）')
    adjusted_score = db.Column(db.Numeric(5, 2), comment='调整后评分（如果裁决是修改评分，存储新评分）')
    verdict = db.Column(db.Text, comment='裁决说明（第三方质检填写）')
    review_materials = db.Column(db.JSON, comment='第三方复查材料（JSON，如图片URLs、说明等）')
    hq_decision = db.Column(db.String(30), comment='总部对申诉结果的决策：cancel_rectify=取消整改, uphold_rectify=维持整改')
    hq_confirmed_at = db.Column(db.DateTime, comment='总部确认时间')
    appealed_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='申诉时间')
    verdict_at = db.Column(db.DateTime, comment='裁决时间')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 申诉的店铺
    store = db.relationship('Store', backref='appeals', lazy=True)
    # 申诉店长
    appealer = db.relationship('User', foreign_keys=[appealer_id], backref='appeals_made', lazy=True)
    # 裁决第三方
    inspector = db.relationship('User', foreign_keys=[inspector_id], backref='appeals_handled', lazy=True)
    
    def __repr__(self):
        return f'<Appeal {self.id}: Submission {self.task_submission_id} by Store {self.store_id}>'


class ManagerNotification(db.Model):
    """
    店长消息通知表
    功能：总部指派/撤销、店铺点评、暗访提交与审核、申诉结果等消息
    """
    __tablename__ = 'manager_notifications'

    id = db.Column(db.BigInteger, primary_key=True, comment='消息ID')
    user_id = db.Column(db.BigInteger, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=True, comment='关联店长ID，无店长时为空；指派店长后关联，撤销后留空')
    type = db.Column(db.String(30), nullable=False, comment='assign/revoke/feedback/submission/rectify/pass/appeal_result')
    title = db.Column(db.String(200), nullable=False, default='', comment='标题')
    content = db.Column(db.Text, comment='正文摘要')
    store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='SET NULL'), comment='关联店铺ID')
    task_submission_id = db.Column(db.BigInteger, db.ForeignKey('task_submissions.id', ondelete='SET NULL'), comment='关联任务提交ID')
    appeal_id = db.Column(db.BigInteger, db.ForeignKey('appeals.id', ondelete='SET NULL'), comment='关联申诉ID')
    is_read = db.Column(db.Boolean, nullable=False, default=False, comment='是否已读')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    store = db.relationship('Store', backref='manager_notifications', lazy=True)
    user = db.relationship('User', backref='manager_notifications', lazy=True)

    def __repr__(self):
        return f'<ManagerNotification {self.id}: {self.type} to user {self.user_id}>'


class ResilienceIndex(db.Model):
    """
    服务韧性指数表模型
    功能：每月计算一次门店的服务韧性指数，直接影响门店加盟评级
    调用情况：由定时任务或后台服务每月计算一次，存储每个店铺的月度指数和排名
    """
    __tablename__ = 'resilience_index'
    
    # 字段定义
    id = db.Column(db.BigInteger, primary_key=True, comment='指数记录ID')
    store_id = db.Column(db.BigInteger, db.ForeignKey('stores.id', ondelete='CASCADE'), nullable=False, comment='店铺ID')
    calculation_month = db.Column(db.String(7), nullable=False, comment='计算月份（格式：YYYY-MM，如"2024-01"）')
    positive_rate = db.Column(db.Numeric(5, 4), nullable=False, default=Decimal('0.0000'), comment='好评率（0.0000-1.0000，权重40%）')
    rectification_timeliness_rate = db.Column(db.Numeric(5, 4), nullable=False, default=Decimal('0.0000'), comment='整改及时率（0.0000-1.0000，72小时内完成的比例，权重30%）')
    rectification_quality_improvement = db.Column(db.Numeric(5, 4), nullable=False, default=Decimal('0.0000'), comment='整改质量提升度（0.0000-1.0000，整改后再次评测的分数提升，权重30%）')
    comprehensive_index = db.Column(db.Numeric(5, 2), nullable=False, default=Decimal('0.00'), comment='综合指数（计算后的最终分数，0-100分）')
    rank = db.Column(db.Integer, comment='排名（当月所有店铺中的排名）')
    calculated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='计算时间')
    deleted_at = db.Column(db.DateTime, comment='软删除时间')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, comment='创建时间')
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, comment='更新时间')
    
    # 关系定义
    # 关联的店铺
    store = db.relationship('Store', backref='resilience_indices', lazy=True)
    
    # 唯一约束：一个店铺一个月只有一条记录
    __table_args__ = (db.UniqueConstraint('store_id', 'calculation_month', name='uk_store_month'),)
    
    def __repr__(self):
        return f'<ResilienceIndex {self.id}: Store {self.store_id} for {self.calculation_month}, Rank {self.rank}>'