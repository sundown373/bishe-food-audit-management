# 作用：应用工厂模式，创建和配置Flask应用
# 类比Java：@Configuration 类，创建和配置 Spring Bean

"""
Flask应用初始化

文件职责：
- 初始化 Flask 应用与扩展（SQLAlchemy/CORS）
- 注册业务蓝图并提供上传文件访问入口

函数清单：
1. create_app(config_name='default') - 应用工厂，负责完整装配
2. serve_upload(filename) - 上传文件静态访问路由（create_app 内部注册）
"""
import os
from flask import Flask, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from config import config

# 初始化扩展
db = SQLAlchemy()
cors = CORS()


def create_app(config_name='default'):
    """
    应用工厂函数
    创建并配置Flask应用
    """
    app = Flask(__name__)
    
    # 加载配置
    app.config.from_object(config[config_name])
    
    # 初始化扩展，Cors处理跨域请求
    db.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config['CORS_ORIGINS']}})
    
    # 注册路由蓝图
    from app.routes import register_blueprints
    register_blueprints(app)

    # 提供上传文件访问（头像等）
    upload_folder = app.config.get('UPLOAD_FOLDER') or os.path.join(os.path.dirname(os.path.dirname(__file__)), 'uploads')
    @app.route('/api/uploads/<path:filename>')
    def serve_upload(filename):
        return send_from_directory(upload_folder, filename)

    # 创建数据库表（开发时使用，如果表已存在则跳过）
    # 注意：如果使用database.sql建表，可以注释掉这行
    # with app.app_context():
    #     db.create_all()
    
    return app

