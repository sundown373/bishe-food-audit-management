"""
多模态 AI 分析客户端（阿里云百炼）

- 图/视频：qwen-vl-plus 解析为「材料一」文本。
- 文本综合：qwen-plus 根据材料一 + 用户点评 + 问卷结果生成「材料二」与结构化评分。

配置从 .env 读取：AI_API_KEY、AI_API_URL（北京地域推荐 dashscope.aliyuncs.com/compatible-mode/v1/chat/completions）。

函数清单：
1. _call_chat() - 统一调用大模型 chat completions 接口
2. _material_1_from_media() - 图/视频解析为客观描述（材料一）
3. _rating_summary() - 问卷评分摘要化（供提示词拼接）
4. analyze_materials() - 主流程：生成材料二、结构化维度与综合分

关键耦合点：
- 本模块输出结构被 task 提交流程直接入库（summary/detail/ai_score）
- 若返回 JSON 结构变化，会影响统计与详情页维度展示
"""

import json
import os
import re
import typing as t

import requests

# 确保能读到 .env（若在 Flask 外单独调用时）
try:
    from dotenv import load_dotenv
    from pathlib import Path
    _env_path = Path(__file__).resolve().parent.parent.parent / ".env"
    if _env_path.exists():
        load_dotenv(_env_path)
except Exception:
    pass

# 从环境变量读取，未设置时北京百炼为默认
AI_API_KEY = os.environ.get("AI_API_KEY") or ""
# 北京地域：https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions
AI_API_URL = (os.environ.get("AI_API_URL") or "").strip() or "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"

MODEL_VL = "qwen-vl-plus"   # 图/视频理解
MODEL_TEXT = "qwen-plus"    # 文本综合


def _call_chat(
    model: str,
    messages: t.List[t.Dict[str, t.Any]],
    *,
    timeout: int = 120,
) -> t.Tuple[t.Optional[str], t.Optional[str]]:
    """
    调用 OpenAI 兼容的 chat completions 接口。
    返回 (content_text, error_message)。成功时 error_message 为 None。
    """
    if not AI_API_KEY:
        return None, "未配置 AI_API_KEY，请在 .env 中设置"
    if not AI_API_URL:
        return None, "未配置 AI_API_URL，请在 .env 中设置"

    headers = {
        "Authorization": "Bearer " + AI_API_KEY,
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
    }

    try:
        r = requests.post(AI_API_URL, json=payload, headers=headers, timeout=timeout)
        r.raise_for_status()
        data = r.json()
    except requests.exceptions.RequestException as e:
        return None, f"请求失败: {str(e)}"
    except json.JSONDecodeError as e:
        return None, f"响应非 JSON: {str(e)}"

    choices = data.get("choices") or []
    if not choices:
        return None, "响应中无 choices"
    msg = choices[0].get("message") or {}
    content = msg.get("content")
    if content is None:
        return None, "响应中无 content"
    return (content.strip() if isinstance(content, str) else str(content)), None


def _material_1_from_media(
    image_urls: t.List[str],
    video_urls: t.List[str],
) -> t.Tuple[t.List[str], t.Optional[str]]:
    """
    用 qwen-vl-plus 将图片、视频解析为「材料一」文本列表。
    返回 (material_1_lines, error)。图片与视频会分别请求，合并为多段描述。
    """
    material_1: t.List[str] = []
    vl_prompt = (
        "你是一名餐饮暗访记录员。请根据提供的图片/视频内容，客观、简洁地描述你看到的场景："
        "包括菜品外观与摆盘、份量、环境、桌面与地面卫生、服务员状态、排队或装修等可见信息。"
        "每段描述用一两句话概括即可，不要编造未见内容。"
    )

    # 图片
    for url in (image_urls or [])[:10]:  # 最多 10 张
        content: t.List[t.Dict[str, t.Any]] = [
            {"type": "text", "text": vl_prompt},
            {"type": "image_url", "image_url": {"url": url}},
        ]
        text, err = _call_chat(MODEL_VL, [{"role": "user", "content": content}], timeout=90)
        if err:
            return material_1, f"图片解析失败: {err}"
        if text:
            material_1.append(f"[图片描述] {text}")

    # 视频（百炼 VL 支持视频 URL，格式与图片类似；若接口不支持可后续改为抽帧）
    for url in (video_urls or [])[:3]:  # 最多 3 条
        content = [
            {"type": "text", "text": vl_prompt + " 当前为视频，请根据视频内容概括关键画面与过程。"},
            {"type": "image_url", "image_url": {"url": url}},
        ]
        text, err = _call_chat(MODEL_VL, [{"role": "user", "content": content}], timeout=120)
        if err:
            return material_1, f"视频解析失败: {err}"
        if text:
            material_1.append(f"[视频描述] {text}")

    return material_1, None


def _rating_summary(rating_detail: t.Optional[dict]) -> str:
    """将问卷 rating_detail 转为简短文本，便于放入 prompt。"""
    if not rating_detail or not isinstance(rating_detail, dict):
        return "无问卷打分。"
    lines = []
    dim_names = {
        "dish": "菜品", "service": "服务", "hygiene": "卫生",
        "environment": "环境", "value": "性价比", "safety": "安全/合规",
    }
    for dim_key, dim_val in rating_detail.items():
        if not isinstance(dim_val, dict):
            continue
        name = dim_names.get(dim_key, dim_key)
        score = dim_val.get("score")
        if score is not None:
            lines.append(f"{name}整体{score}星")
    return "；".join(lines) if lines else "无问卷打分。"


def analyze_materials(
    image_urls: t.Optional[t.List[str]] = None,
    video_urls: t.Optional[t.List[str]] = None,
    user_comment: t.Optional[str] = None,
    rating_detail: t.Optional[dict] = None,
) -> t.Dict[str, t.Any]:
    """
    多模态 AI 分析：材料一（图/视频→文本）+ 材料二（综合总结 + 结构化评分）。

    1. 若有 image_urls 或 video_urls，用 qwen-vl-plus 生成「材料一」文本列表。
    2. 用 qwen-plus 将「材料一」+ 用户主观点评 + 问卷打分综合成「材料二」：
       - 一段综合文字总结（material_2_summary）
       - 结构化 JSON（material_2_structured，含各维度评分与简要结论）
       - ai_score：0-100 综合分（由模型输出或从结构化结果解析）
    """
    image_urls = image_urls or []
    video_urls = video_urls or []
    material_1: t.List[str] = []
    material_2_summary = ""
    material_2_structured: t.Dict[str, t.Any] = {}
    ai_score: t.Optional[float] = None

    # Step 1: 图/视频 → 材料一（为后续文本模型提供“可追溯依据”）
    if image_urls or video_urls:
        material_1, err = _material_1_from_media(image_urls, video_urls)
        if err:
            return {
                "material_1": material_1,
                "material_2_summary": "",
                "material_2_structured": {},
                "ai_score": None,
                "error": err,
            }

    # Step 2: 材料一 + 点评 + 问卷 → 材料二（qwen-plus）
    # 注意：此处输出同时面向“展示”和“入库统计”，字段稳定性优先
    rating_text = _rating_summary(rating_detail)
    material_1_text = "\n".join(material_1) if material_1 else "（无图片/视频解析内容）"
    user_text = (user_comment or "").strip() or "（无用户主观点评）"

    system_prompt = (
        "你是餐饮暗访报告分析员。根据「材料一」（来自图片/视频的客观描述）、用户主观点评和问卷星级，"
        "输出一段综合总结（200字以内），以及一个 JSON 对象，用于结构化评分。"
        "只对在材料中【有明确依据】的维度给出评分；对完全没有信息的维度，可以省略不写。"
        "JSON 必须包含字段："
        "summary（与综合总结一致）、"
        "dimensions（对象，对每个实际给出评分的维度，如 dish/service/hygiene/environment/value/safety，"
        "值为 {score: 1-5, comment: 一句话, has_evidence: true/false}，其中 has_evidence 表示该维度是否基于材料有明确证据），"
        "overall_score_100（0-100 的综合分）。"
        "如果某个维度在材料中几乎没有信息，则可以完全不在 dimensions 中出现；"
        "若仍需出现，必须将 has_evidence 设为 false，并在 comment 中说明“材料中无明显信息，仅作默认评价”。"
        "只输出一段文字总结 + 一个 ```json ... ``` 代码块，不要其他解释。"
    )
    user_prompt = (
        f"【材料一】\n{material_1_text}\n\n"
        f"【用户主观点评】\n{user_text}\n\n"
        f"【问卷星级】\n{rating_text}\n\n"
        f"请给出综合总结和上述 JSON。"
    )

    text_2, err = _call_chat(
        MODEL_TEXT,
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        timeout=90,
    )
    if err:
        return {
            "material_1": material_1,
            "material_2_summary": "",
            "material_2_structured": {},
            "ai_score": None,
            "error": err,
        }

    # 解析综合总结与 JSON
    summary = ""
    json_block = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text_2 or "")
    if json_block:
        raw = json_block.group(1).strip()
        summary = (text_2 or "").replace(json_block.group(0), "").strip()
        try:
            material_2_structured = json.loads(raw)
            ai_score = material_2_structured.get("overall_score_100")
            if ai_score is not None:
                ai_score = float(ai_score)
        except json.JSONDecodeError:
            material_2_structured = {"raw_summary": text_2}
    else:
        summary = (text_2 or "").strip()
        material_2_structured = {"summary": summary}

    if not summary and text_2:
        summary = text_2[:500]

    return {
        "material_1": material_1,
        "material_2_summary": summary,
        "material_2_structured": material_2_structured,
        "ai_score": ai_score,
        "error": None,
    }
