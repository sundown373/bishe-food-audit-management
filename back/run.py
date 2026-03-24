"""
开发环境启动文件
用于本地开发调试

文件职责：
- 读取运行环境并创建 Flask 应用实例
- 仅用于开发模式本地启动，不作为生产进程入口

函数/入口清单：
1. create_app(config_name) - 应用工厂（从 app 包导入）
2. __main__ 启动入口 - 调用 app.run 启动调试服务
"""
import os
from app import create_app

# 从环境变量获取配置环境，默认为development
config_name = os.getenv('FLASK_ENV', 'development')
app = create_app(config_name)

if __name__ == '__main__':
    # 开发环境配置
    app.run(
        host='0.0.0.0',  # 允许外部访问
        port=5000,       # 端口号
        debug=True       # 开启调试模式
    )

