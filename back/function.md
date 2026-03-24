# 功能清单

> 文档用途：按角色追踪功能完成度与迭代优先级。  
> 维护说明：需求评审后先更新本清单，再进入开发，以减少遗漏。

本文档按角色记录已实现与待实现功能，便于迭代与验收。

---

## 任务/提交进度阶段说明（考级式）

暗访任务从「发布」到「结束」有一条清晰的阶段线，**用户、总部、店长**都应在列表/详情中看到**当前处于哪一阶段**，并能在**当前页一键跳转完成下一步**，避免「不知道进度、不知道下一步该干啥」。

### 阶段定义（以「单次接单+提交」为一条线）

| 阶段码 | 阶段名称 | 说明 | 下一步操作（谁来做） |
|--------|----------|------|----------------------|
| 1 | 已接单 | 用户已接单，尚未提交 | 用户：去提交（上传音视频） |
| 2 | 待审核 | 用户已提交，等待总部审核 | 总部：去审核（通过/需整改+整改标准） |
| 3 | 需整改 | 总部审核为需修改，等待店长整改 | 店长：去整改（上传整改前后图、72h 等） |
| 4 | 整改待确认 | 店长已整改，可视为闭环或进入申诉 | 总部/系统：可标记通过或等待申诉 |
| 5 | 申诉中 | 店长已发起申诉，等待第三方裁决 | 第三方：去裁决 |
| 6 | 已结束 | 审核通过且无申诉，或申诉已裁决 | — |

说明：是否 72h 内整改、是否发起申诉等，可在各阶段下用子状态区分；前端展示时用「阶段 + 子状态」即可（如「需整改 · 待店长处理」）。

### 体验目标

- **用户**：在「我的任务」列表中每条看到阶段（如「待提交」「待审核」「已通过」），并可直接点「去提交」或「查看详情」进入对应页完成下一步。
- **总部**：在工作台或「待审核列表」中看到哪些提交处于「待审核」，点进某条即可进入审核页完成审核。
- **店长**：在「待整改列表」或本店任务中看到哪些提交处于「需整改」，点进某条即可进入整改页上传材料。

后端需支持：列表/详情返回 **stage（阶段码或阶段名）**、以及完成下一步所需的 **跳转参数**（如 task_id、task_acceptance_id、task_submission_id）。

---

## 一、总部（Headquarters）

### 1. 店铺管理

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 店铺新增 | 总部创建店铺，必填名称、地址、经纬度、总部ID | POST /api/stores | 已实现 |
| 店铺删除 | 软删除店铺 | DELETE /api/stores/:id | 已实现 |
| 店铺查看 | 列表（按总部/状态筛选）、详情 | GET /api/stores, GET /api/stores/:id | 已实现 |
| 店铺信息修改 | 更新名称、地址、经纬度、电话、描述、状态、店长 | PUT /api/stores/:id | 已实现 |

### 2. 任务管理

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 任务发布 | 创建暗访任务，关联店铺与总部 | POST /api/tasks | 已实现 |
| 任务列表 | 按状态、总部ID、店铺ID（store_id）筛选；店长调用时仅返回其管理店铺下的任务 | GET /api/tasks | 已实现；store_id 与店长鉴权为补充功能 |
| 任务详情 | 含任务信息及该任务下的提交、审核记录 | GET /api/tasks/:id | 已实现 |
| 任务更新 | 修改标题、描述、截止时间、状态等 | PUT /api/tasks/:id | 已实现 |
| 任务取消 | 将任务设为已取消（status=3） | PUT /api/tasks/:id（含 status） | 已实现 |

### 3. 任务提交的审核

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 待审核提交列表 | 总部从工作台直达「待审核」的提交列表，每条带阶段、task_id、submission_id，可跳转审核页 | GET 待审核提交列表（如 /api/tasks/pending-reviews?headquarters_id=） | 补充功能 |
| 总部审核 | 对用户提交进行通过/驳回，填写整改标准（type=2） | POST /api/feedbacks/reviews | 已存在接口，待与前端联调 |
| 任务/提交阶段展示 | 任务详情中每条提交带阶段（待审核/需整改/已通过等），便于总部识别并跳转审核 | GET /api/tasks/:id 已含 submissions+reviews，前端可算阶段；或接口直接返回 stage | 已实现/可增强 |

### 4. 各项指标

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 指标计算并落库 | 按规则计算服务韧性指数，写入 resilience_index（每月或触发） | POST /api/stats/resilience/calculate | 已实现 |
| 指标查询与展示 | 总部查看各店服务韧性指数、排名、历史 | GET /api/stats/resilience，GET /api/stats/resilience/store/:id | 已实现 |

### 5. 总部工作台

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 工作台概览 | 店铺数、任务数（总数/各状态）、待审核提交数；可从待审核数跳转至「待审核提交列表」 | GET /api/stats/dashboard | 已实现 |
| 指派/更换店长 | 在店铺信息修改中更新 manager_id | PUT /api/stores/:id | 已支持 |

---

## 二、用户/匿名众测员（User）

### 1. 登录与个人

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 微信登录 | code 换 openid 后登录 | POST /api/users/openid，POST /api/users/login | 已实现 |
| 注册 | 选择角色、昵称、手机、头像 | POST /api/users/register | 已实现 |
| 个人信息 | 查看、修改昵称/头像/手机 | GET /api/users/info，PUT /api/users/info | 已实现 |
| 个人资料扩展 | 地址、活动范围、最大接单距离等（完善后推送更准） | 扩展 PUT /api/users/info 或 user_profile 接口 | 补充功能 |
| 评级历史 | 查看本人评级变更记录 | GET /api/users/rating-history | 已实现 |
| 我的优惠券/奖励 | 查看本人优惠券（未使用/已使用/已过期） | GET /api/coupons?user_id= 或 /api/users/me/coupons | 补充功能 |

### 2. 任务（暗访）

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 任务列表 | 查看可接任务（可按状态、LBS 附近）；可接列表可排除已接、且需用户有关键信息才推送 | GET /api/tasks | 已实现；推送校验为补充功能 |
| 任务详情 | 查看单任务信息 | GET /api/tasks/:id | 已实现 |
| 接单 | 用户接单暗访任务 | POST /api/tasks/:id/accept | 已实现 |
| 提交任务 | 上传音视频等完成提交（需 task_acceptance_id，从「我的任务」列表或详情获取） | POST /api/tasks/:id/submit | 已实现 |
| 我的任务（含进度与跳转） | 我接的：列表每条带 **阶段**（已接单/待提交、待审核、需整改、已通过等）、**task_acceptance_id**、**submission_id**（若有）、**下一步**（去提交/查看详情）；可在此页直接跳转完成下一步。我发布的：列表带任务状态。 | GET /api/tasks/my-tasks?type=accepted 增强返回；或 GET /api/tasks/:id 详情 | **重点补充**：my-tasks 需返回 stage、task_acceptance_id、submission 状态等 |

### 3. 自发反馈

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 可选店铺列表 | 用户发起自发点评前需选择店铺；支持按名称/LBS 或全部可点评店铺列表 | GET /api/stores 支持不传 headquarters_id 或单独用户侧店铺列表 | 补充功能 |
| 提交自发点评 | 对店铺非任务点评（内容、评分、图/视频） | POST /api/feedbacks | 已实现 |
| 反馈列表/详情 | 按店铺查反馈、单条详情 | GET /api/feedbacks，GET /api/feedbacks/:id | 已实现 |

---

## 三、店长（Store Manager）

### 1. 本店与任务

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 本店信息 | 查看自己管理的店铺（按 manager_id 筛，仅返回本人管理的店） | GET /api/stores?manager_id= | 补充功能（后端需支持 manager_id 筛选） |
| 本店任务 | 可筛选查看本店任务；仅能查 manager_id=当前用户的店铺下的任务 | GET /api/tasks?store_id=；店长身份时后端鉴权 | 补充功能（GET /api/tasks 支持 store_id + 店长鉴权） |
| 任务详情 | 本店某任务详情及提交、审核记录 | GET /api/tasks/:id | 已实现 |

### 2. 整改与申诉

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 待整改提交列表 | 店长直达「需整改」的提交列表（本店、总部审核为需修改），每条带阶段、task_id、submission_id，可跳转整改页 | GET 待整改提交列表（如 /api/tasks/pending-rectify?store_id= 或 manager_id=） | 补充功能 |
| 店长整改 | 上传整改前后图、是否 72h 内、整改质量（创建 type=3 审核记录） | POST /api/feedbacks/reviews | 已存在接口，待与前端联调 |
| 发起申诉 | 对某次任务提交结果申诉（当前仅支持对任务提交申诉） | POST /api/appeals | 已实现 |
| 我的申诉 | 查看本人发起的申诉列表与详情 | GET /api/appeals?appealer_id=，GET /api/appeals/:id | 已实现 |

### 3. 本店指标（图表）

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 本店服务韧性指数 | 店长查看自己店铺的指数、排名、历史（仅限 manager_id=当前用户的店铺） | GET /api/stats/resilience/store/:store_id；后端校验 store.manager_id | 补充功能（接口已有，需加店长鉴权） |

---

## 四、第三方质检（Third-party Inspector）

| 功能 | 说明 | 接口 | 状态 |
|------|------|------|------|
| 待处理申诉列表 | 查看待裁决申诉 | GET /api/appeals?status=0 | 已实现 |
| 申诉详情（含完整链条） | 查看单条申诉时需看到关联的 **task_submission**（音视频、AI 分数、摘要）及该提交的 **reviews**（总部审核、店长整改等），便于裁决；可在详情接口中嵌套返回或前端再调任务详情 | GET /api/appeals/:id 增强返回 | 补充功能 |
| 裁决申诉 | 维持原判 / 修改评分 / 撤销评价 | POST /api/appeals/:id/handle | 已实现 |

---

## 五、补充功能与优化项（汇总）

以下为讨论后建议纳入的补充功能，便于与前端联调及答辩演示。**进度阶段可视化与快捷跳转** 作为重点，保证用户与总部都能清晰看到阶段并在此页完成下一步。

### 5.1 进度与阶段（重点）

| 序号 | 补充功能 | 所属角色 | 说明 | 状态 |
|------|----------|----------|------|------|
| 1 | 我的任务列表带阶段与跳转 | 用户 | GET /api/tasks/my-tasks（type=accepted）返回每条带 **stage**、**task_acceptance_id**、**submission_id**（若有）、**submission_status**；前端可展示「待提交/待审核/已通过」等并提供「去提交」「查看详情」跳转 | 待实现 |
| 2 | 待审核提交列表 | 总部 | GET 待审核提交列表（如 /api/tasks/pending-reviews?headquarters_id=），每条带 task_id、submission_id、阶段等，从工作台可直达并跳转审核页 | 待实现 |
| 3 | 待整改提交列表 | 店长 | GET 待整改提交列表（本店、总部审核为需修改），每条带 task_id、submission_id，可跳转整改页 | 待实现 |
| 4 | 申诉详情带完整链条 | 第三方 | GET /api/appeals/:id 返回中嵌套关联的 task_submission（音视频、AI 分、摘要）及 reviews，裁决前无需再拼接口 | 待实现 |

### 5.2 其他补充功能

| 序号 | 补充功能 | 所属角色 | 说明 | 状态 |
|------|----------|----------|------|------|
| 5 | 我的优惠券/奖励 | 用户 | GET 我的优惠券（按 user_id、状态筛选），闭环奖励体系 | 待实现 |
| 6 | 任务列表 store_id + 店长鉴权 | 店长 | GET /api/tasks 支持 store_id；店长身份仅能查本人管理店铺下的任务 | 待实现 |
| 7 | 店长查本店指标鉴权 | 店长 | 调用本店韧性指数接口时校验 store.manager_id = 当前用户 | 待实现 |
| 8 | 推送/可接任务前校验 | 用户 | 用户无关键信息（如最近位置或活动范围）时不推任务或返回提示完善资料 | 待实现 |
| 9 | 个人资料扩展 | 用户 | 支持地址、活动范围、最大接单距离等写入与读取，与推送规则配套 | 待实现 |
| 10 | 用户可选店铺列表 | 用户 | 自发点评前选店；GET /api/stores 支持不传 headquarters_id 或单独用户侧接口 | 待实现 |

**可选优化（可后置）**：可接任务列表排除该用户已接过的任务；评分/指数按时间维度聚合接口（按前端图表需求再补）。  

**后续扩展**：对「自发点评」（feedbacks）的申诉当前未实现，仅支持对任务提交的申诉；若产品需要可单独设计点评申诉流程与接口。

---

## 六、功能执行顺序（操作手册）

以下按「谁在什么阶段做什么」列出推荐执行顺序，便于联调与演示。

### 6.1 总部侧流程

1. **登录** → 使用 role_type=1 的账号登录（或注册时选「总部」）。
2. **工作台** → 调用 `GET /api/stats/dashboard?headquarters_id={id}` 查看店铺数、任务数、待审核数；从「待审核数」可跳转至**待审核提交列表**，在列表中点某条进入审核页完成审核。
3. **店铺** →  
   - 创建：`POST /api/stores`（name、address、latitude、longitude、headquarters_id 必填）。  
   - 列表：`GET /api/stores?headquarters_id={id}`。  
   - 详情/修改/删除：`GET/PUT/DELETE /api/stores/:id`。
4. **任务** →  
   - 发布：`POST /api/tasks`（title、store_id、headquarters_id、latitude、longitude 必填）。  
   - 列表：`GET /api/tasks?headquarters_id={id}`。  
   - 详情（含提交与审核）：`GET /api/tasks/:id`。  
   - 更新/取消：`PUT /api/tasks/:id`（如 body 中 `status: 3` 表示取消）。
5. **审核** → 对某条任务提交做总部审核：`POST /api/feedbacks/reviews`（task_submission_id、type=2、reviewer_id、review_status、rectification_standard 等）。
6. **指标** →  
   - 计算：`POST /api/stats/resilience/calculate`（body 或 query：month=YYYY-MM，可选 headquarters_id）。  
   - 列表：`GET /api/stats/resilience?month=YYYY-MM&headquarters_id={id}`。  
   - 单店历史：`GET /api/stats/resilience/store/:store_id`。

### 6.2 用户/匿名众测员侧流程

1. **登录/注册** → 微信登录或注册（role_type=2）。
2. **完善资料（补充）** → 填写地址、活动范围、最大接单距离等（推送与可接任务依赖关键信息）。
3. **任务列表** → `GET /api/tasks`（可选 status、latitude、longitude 做 LBS；后端可校验有关键信息才返回可接任务）。
4. **接单** → `POST /api/tasks/:task_id/accept`（body：user_id）。
5. **提交任务** → `POST /api/tasks/:task_id/submit`（task_acceptance_id、user_id、audio_url 等）。
6. **我的任务（含进度与跳转）** → `GET /api/tasks/my-tasks?user_id={id}&type=accepted`；列表每条应带阶段（待提交/待审核/已通过等）、task_acceptance_id、submission_id（若有），用户可在此页直接点「去提交」或「查看详情」完成下一步。进详情用 `GET /api/tasks/:id`。
7. **我的优惠券（补充）** → `GET /api/coupons?user_id=` 或 `/api/users/me/coupons`（按状态筛选）。
8. **自发反馈** → `POST /api/feedbacks`（store_id、user_id、content、rating 等）。
9. **个人中心** → `GET /api/users/info?user_id=`、`PUT /api/users/info`、`GET /api/users/rating-history?user_id=`。

### 6.3 店长侧流程

1. **登录** → 使用 role_type=3 的账号（且已被总部指派为某店 manager_id）。
2. **本店信息（补充）** → `GET /api/stores?manager_id={id}` 仅返回本人管理的店铺。
3. **本店任务（补充）** → `GET /api/tasks?store_id={id}`（仅允许查本人管理店铺的 store_id；后端鉴权）。
4. **待整改列表（补充）** → 从列表或工作区进入「待整改提交」列表，点某条跳转整改页上传材料。
5. **任务详情** → `GET /api/tasks/:id` 含提交与审核。
6. **本店指标图表（补充）** → `GET /api/stats/resilience/store/:store_id`（后端校验 store.manager_id=当前用户）。
7. **整改** → 对需整改的提交创建店长审核记录：`POST /api/feedbacks/reviews`（type=3、reviewer_id、before_photo_urls、after_photo_urls、is_within_72h、review_status 等）。
8. **申诉** → 创建：`POST /api/appeals`（task_submission_id、store_id、appealer_id、appeal_reason、appeal_evidence、original_score）。查看：`GET /api/appeals?appealer_id={id}`、`GET /api/appeals/:id`。

### 6.4 第三方质检侧流程

1. **登录** → 使用 role_type=4 的账号。
2. **待处理申诉** → `GET /api/appeals?status=0`。
3. **申诉详情** → `GET /api/appeals/:id`（补充功能：详情中带关联 submission 与 reviews，便于裁决前看完整链条）。
4. **裁决** → `POST /api/appeals/:id/handle`（inspector_id、status：2=维持/3=修改评分/4=撤销，verdict；若修改评分则 adjusted_score）。

### 6.5 整体业务顺序（演示建议）

1. 总部：建店铺 → 发任务 → （可选）看工作台。  
2. 用户：看任务列表 → 接单 → 提交任务（音视频 URL 等）。  
3. 总部：看任务详情（含提交）→ 对提交做审核（通过/需整改+整改标准）。  
4. 店长：看本店任务与提交 → 对需整改项做整改（上传图、72h 等）→ 若有异议则发起申诉。  
5. 第三方：看待处理申诉 → 查看详情 → 裁决。  
6. 总部：触发指标计算（某月）→ 查看各店服务韧性指数与排名。

以上顺序可作为联调、演示与前端开发的执行顺序参考。标有「补充」的步骤对应第五章补充功能，实现后即可按此流程跑通。**进度与阶段**相关接口（我的任务增强、待审核列表、待整改列表、申诉详情链条）实现后，用户与总部均可「看到阶段、当前页跳转下一步」，体验与考级进度类似。
