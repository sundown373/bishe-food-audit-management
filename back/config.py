# 作用：定义应用的配置信息
# 类比Java：application.properties 或 @ConfigurationProperties 类

"""
Configuration file for Flask application
支持开发环境和生产环境的配置分离

文件职责：
- 统一管理运行配置（数据库、CORS、上传、第三方服务）
- 按环境输出配置类，供应用工厂按需加载

函数/类清单：
1. Config - 基础配置（所有环境共享）
2. DevelopmentConfig - 开发环境配置
3. ProductionConfig - 生产环境配置
4. config - 配置映射字典（development/production/default）
"""
import os
from pathlib import Path
from dotenv import load_dotenv

# 加载.env文件中的环境变量
basedir = Path(__file__).parent.absolute()
env_path = basedir / '.env'
if env_path.exists():
    load_dotenv(env_path)


class Config:
    """基础配置类"""
    # 应用密钥（用于session加密等）
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'dev-secret-key-change-in-production'
    
    # 数据库配置：优先使用环境变量，避免在代码中硬编码账号/密码
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL')
    if not SQLALCHEMY_DATABASE_URI:
        raise ValueError("DATABASE_URL must be set in environment")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ECHO = False  # 是否打印SQL语句（开发时设为True便于调试）
    
    # CORS配置
    CORS_ORIGINS = ['*']  # 开发环境允许所有来源，生产环境应该限制
    
    # 文件上传配置
    MAX_CONTENT_LENGTH = 100 * 1024 * 1024  # 最大上传100MB
    UPLOAD_FOLDER = os.path.join(basedir, 'uploads')
    
    # AI API配置（根据实际使用的服务商配置）
    AI_API_KEY = os.environ.get('AI_API_KEY') or ''
    AI_API_URL = os.environ.get('AI_API_URL') or ''
    
    # 微信小程序配置（用于 code 换 openid）
    WECHAT_APP_ID = os.environ.get('WECHAT_APP_ID') or ''
    WECHAT_APP_SECRET = os.environ.get('WECHAT_APP_SECRET') or ''

    # 腾讯云COS配置（如果使用）
    COS_SECRET_ID = os.environ.get('COS_SECRET_ID') or ''
    COS_SECRET_KEY = os.environ.get('COS_SECRET_KEY') or ''
    COS_REGION = os.environ.get('COS_REGION') or ''
    COS_BUCKET = os.environ.get('COS_BUCKET') or ''


class DevelopmentConfig(Config):
    """开发环境配置"""
    DEBUG = True
    SQLALCHEMY_ECHO = True  # 开发环境打印SQL语句


class ProductionConfig(Config):
    """生产环境配置"""
    DEBUG = False
    SQLALCHEMY_ECHO = False
    # 生产环境应该从环境变量读取敏感信息
    SECRET_KEY = os.environ.get('SECRET_KEY')
    if not SECRET_KEY:
        raise ValueError("SECRET_KEY must be set in production environment")
    if not os.environ.get('DATABASE_URL'):
        raise ValueError("DATABASE_URL must be set in production environment")


# 配置字典
config = {
    'development': DevelopmentConfig,
    'production': ProductionConfig,
    'default': DevelopmentConfig
}

