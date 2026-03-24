"""
路由模块初始化
统一管理所有API路由蓝图，注册到Flask应用

函数清单：
1. register_blueprints(app) - 注册所有路由蓝图到Flask应用

执行流程：
app/__init__.py 调用 → 导入所有蓝图 → 注册到Flask应用 → 路由生效

关键耦合点：
- 这里集中导入所有 route 模块，若某路由文件导入失败会影响全站启动
- 新增业务路由时需在本文件完成蓝图注册，否则接口不会生效
"""

from app.routes.user import user_bp
from app.routes.task import task_bp
from app.routes.store import store_bp
from app.routes.feedback import feedback_bp
from app.routes.appeal import appeal_bp
from app.routes.stats import stats_bp
from app.routes.manager_application import manager_app_bp
from app.routes.notification import notification_bp
from app.routes.coupon import coupon_bp


def register_blueprints(app):
    """
    注册所有路由蓝图
    功能：将所有路由蓝图注册到Flask应用，使路由生效
    调用情况：在app/__init__.py的create_app()函数中调用
    参数：app - Flask应用实例
    """
    app.register_blueprint(user_bp)
    app.register_blueprint(task_bp)
    app.register_blueprint(store_bp)
    app.register_blueprint(feedback_bp)
    app.register_blueprint(appeal_bp)
    app.register_blueprint(stats_bp)
    app.register_blueprint(manager_app_bp)
    app.register_blueprint(notification_bp)
    app.register_blueprint(coupon_bp)

