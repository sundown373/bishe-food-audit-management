"""
腾讯云 COS 客户端封装

用途：
- 将本地上传的图片/视频文件上传到腾讯云 COS 存储桶
- 返回可直接在前端使用的公网 URL

配置来源：
- 在 .env / config.py 中配置：
  - COS_SECRET_ID
  - COS_SECRET_KEY
  - COS_REGION    例如 ap-guangzhou
  - COS_BUCKET    例如 bishe-xxxxxx

函数清单：
1. _get_client() - 按配置构建 COS SDK 客户端
2. upload_file_to_cos() - 上传文件对象并返回可访问 URL

关键耦合点：
- 上传 URL 会直接写入业务表（头像/任务素材）
- 若 bucket/region 变更，历史 URL 与新 URL 策略需统一管理
"""

import os
import typing as t

from qcloud_cos import CosConfig, CosS3Client  # type: ignore

from flask import current_app


def _get_client() -> CosS3Client:
    """
    根据当前 Flask 配置创建 COS 客户端。
    """
    secret_id = current_app.config.get("COS_SECRET_ID") or ""
    secret_key = current_app.config.get("COS_SECRET_KEY") or ""
    region = current_app.config.get("COS_REGION") or ""

    if not (secret_id and secret_key and region):
        raise RuntimeError("COS 配置不完整，请在 .env 中设置 COS_SECRET_ID/COS_SECRET_KEY/COS_REGION/COS_BUCKET")

    config = CosConfig(
        Region=region,
        SecretId=secret_id,
        SecretKey=secret_key,
        Token=None,
        Scheme="https",
    )
    return CosS3Client(config)


def upload_file_to_cos(
    bucket: t.Optional[str],
    key: str,
    fileobj,
    content_type: t.Optional[str] = None,
) -> str:
    """
    上传文件对象到 COS，并返回公网可访问 URL。

    :param bucket: 存储桶名称，不传则从配置中读取 COS_BUCKET
    :param key: 对象键，例如 'uploads/avatar/xxx.jpg'
    :param fileobj: 文件对象（可以是 Flask 的 FileStorage 或二进制流）
    :param content_type: Content-Type，可选
    """
    client = _get_client()
    bucket_name = bucket or (current_app.config.get("COS_BUCKET") or "")
    if not bucket_name:
        raise RuntimeError("COS_BUCKET 未配置")

    put_kwargs = {
        "Bucket": bucket_name,
        "Body": fileobj,
        "Key": key,
        "EnableMD5": False,
    }
    if content_type:
        put_kwargs["ContentType"] = content_type

    client.put_object(**put_kwargs)

    region = current_app.config.get("COS_REGION") or ""
    # 标准访问域名：<bucket>.cos.<region>.myqcloud.com
    url = f"https://{bucket_name}.cos.{region}.myqcloud.com/{key.lstrip('/')}"
    return url

