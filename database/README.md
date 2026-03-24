# 数据库设计说明文档

> 文档用途：数据库建模、建表执行与字段语义说明。  
> 维护说明：数据库结构变更后，请同步更新表结构、索引与迁移步骤。

## 数据库基本信息
- **数据库名**：`food_rating`
- **数据库类型**：MySQL
- **字符集**：utf8mb4（支持emoji和特殊字符）
- **排序规则**：utf8mb4_unicode_ci

## 部署说明

### 在云服务器上执行建表脚本
```bash
# 方式1：使用 source 命令（推荐）
sudo mysql
USE food_rating;
source /home/ubuntu/keshe/database.sql;  # 注意：路径可能需要根据实际情况调整

# 方式2：直接执行SQL文件
mysql -u root -p food_rating < database.sql

# 方式3：在MySQL命令行中
mysql -u root -p
USE food_rating;
source /path/to/database.sql;
```

**注意**：执行前确保数据库 `food_rating` 已经创建：
```sql
CREATE DATABASE food_rating CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

## 数据库表设计思路

### 核心设计原则
1. **用户统一管理**：所有角色（总部、用户、店长、第三方）统一存储在 `users` 表中，通过 `role_type` 字段区分
2. **角色类型编码**：
   - 1 = 总部 (Headquarters)
   - 2 = 用户/匿名众测员 (User/Anonymous Tester)
   - 3 = 店长 (Store Manager)
   - 4 = 第三方质检 (Third-party Inspector)
3. **数据共享**：多个角色共用的表（如任务表、反馈表）通过关联用户ID和角色类型来区分权限

## 最终确定的表结构（已确认）

### 核心设计确认
- ✅ **任务接单**：方案3，保留 `task_acceptance` 表（记录接单信息）
- ✅ **反馈表设计**：方案A，使用 `task_reviews` 表，用 `type` 字段区分不同类型
- ✅ **用户评级**：星级制（1-5星），存储在 `users.rating` 字段
- ✅ **软删除**：所有表添加 `deleted_at` 字段，支持回收站机制
- ✅ **审计字段**：所有表添加 `created_at`、`updated_at` 字段
- ✅ **商品表**：不需要，商品评价可通过自发反馈（feedbacks表）实现

---

## 表结构详细规划

### 1. 用户相关表

#### 1.1 users（用户表）- 核心表
- **功能**：存储所有角色的用户信息（四级角色统一管理）
- **关键字段**：
  - `id`：主键
  - `wechat_openid`：微信openid（登录凭证）
  - `role_type`：角色类型（1=总部, 2=用户/匿名众测员, 3=店长, 4=第三方质检）
  - `nickname`：昵称（匿名显示用）
  - `phone`：手机号（可选）
  - `avatar_url`：头像URL（可选）
  - `rating`：用户评级（1-5星，默认3星，影响任务推送权重）
  - `status`：状态（0=禁用, 1=正常）
  - `last_login_at`：最后登录时间
  - `deleted_at`：软删除时间（NULL表示未删除）
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`role_type`, `rating`, `wechat_openid`, `deleted_at`

#### 1.2 user_rating_history（用户评级历史表）
- **功能**：记录用户评级变化历史，用于追踪用户质量变化和数据分析
- **关键字段**：
  - `id`：主键
  - `user_id`：用户ID（外键 → users.id）
  - `old_rating`：旧评级
  - `new_rating`：新评级
  - `change_reason`：变更原因（完成任务/任务质量差等）
  - `related_task_id`：关联任务ID（如果是因任务改变评级）
  - `created_at`：变更时间
- **索引**：`user_id`, `created_at`

#### 1.3 用户画像扩展（行为数据 + 地理位置）

在保留现有 `users`、`user_rating_history` 的前提下，通过**新增画像相关表**和**行为数据来源映射**完善用户画像，支撑 LBS 推送与任务质量分析。

**1）行为数据从哪里来**

| 画像维度 | 数据来源 | 说明 |
|----------|----------|------|
| 任务完成数量/频率 | `task_acceptance` + `task_submissions` | 按 user_id 统计已完成数、按周/月聚合 |
| 任务类型偏好 | `task_acceptance` → `tasks` → `stores` | 可后续在 tasks 加 category/store_type，统计用户接单类型分布 |
| 任务完成质量（除评级外） | `task_submissions.ai_score`、`task_reviews.score` | 平均分、方差等写入画像汇总 |
| 任务响应速度 | `task_acceptance.accepted_at` 与 `task_notifications.push_time` 差；`completed_at - accepted_at` | 响应时长、平均完成时长写入画像 |

上述统计结果写入 **user_profile**（或 user_profile_dynamic），由定时任务或接单/提交/审核时增量更新。

**2）地理位置**

- **当前拉取**：用户打开小程序、接单、提交任务时上报经纬度，写入 `users` 的 `last_latitude`/`last_longitude`/`last_location_at`（便于 LBS 粗筛）和/或 **user_profile** 的当前坐标。
- **活动范围**：用 **user_mobility_pattern** 存「按日 + 时段」的活动中心点与半径（DECIMAL 经纬度即可），用于 LBS 预测「用户常出现的时段与区域」。

**3）参考表与取舍**

- **user_profile_static / user_profile_dynamic**：合并为一张 **user_profile**（或拆成两张），包含静态（实名、年龄段、职业、吃货等级等可选）与动态（任务数、完成率、平均完成时长、当前/常用位置、偏好时段、可用性、最大接单距离等）。动态字段由现有表统计或上报更新。
- **user_mobility_pattern**：保留但做**简化**：`user_id, date, time_slot, center_latitude, center_longitude, radius_m, frequency`，用 DECIMAL 存经纬度，便于与现有栈兼容。
- **task_feedback_loop**：不单独建表，在 **task_reviews** 上增加字段（如 `issue_category`、`issue_severity`、`store_response_time`、`fix_quality_score`）表达「问题类别→整改→质量」闭环；如需按用户维度汇总，用 **user_impact_score**。
- **user_impact_score**：新建一张**汇总表**，存每用户的「发现问题数、高严重性数、门店整改率、平均整改时长、影响力排名、月度贡献」等，由 task_reviews + appeals 等统计更新。

**4）实施顺序建议**

1. 在 **users** 上增加 `last_latitude`、`last_longitude`、`last_location_at`、`max_accept_distance`（可选），用于 LBS 与推送。
2. 新增 **user_profile**：行为汇总 + 地理 + 偏好 + 可用性，与现有表主键、字符集一致。
3. 新增 **user_mobility_pattern**：简化版时空行为，支撑 LBS 预测。
4. **task_reviews** 增加闭环相关字段；新增 **user_impact_score**，由后台任务或事件驱动更新。

增量 DDL 见 **`database_user_profile.sql`**。执行顺序：先执行 `database.sql` 建库建表，再执行 `database_user_profile.sql`（仅需执行一次；若已执行过，再次执行前需去掉其中的 ALTER 或新表已存在会报错）。

---

### 2. 总部相关表

#### 2.1 stores（店铺表）
- **功能**：存储店铺信息，由总部手动注册
- **关键字段**：
  - `id`：主键
  - `name`：店铺名称
  - `address`：地址
  - `detail_address`：详细地址
  - `latitude`：纬度（LBS定位）
  - `longitude`：经度（LBS定位）
  - `headquarters_id`：所属总部ID（外键 → users.id，role_type=1）
  - `manager_id`：店长ID（外键 → users.id，role_type=3，可为NULL）
  - `status`：店铺状态（0=关闭, 1=正常, 2=停业）
  - `phone`：店铺电话（可选）
  - `description`：店铺描述（可选）
  - `deleted_at`：软删除时间
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`headquarters_id`, `manager_id`, `status`, `latitude/longitude`（空间索引）

#### 2.2 tasks（暗访任务表）
- **功能**：总部发布的暗访任务
- **关键字段**：
  - `id`：主键
  - `title`：任务标题
  - `description`：任务描述/要求
  - `store_id`：关联店铺ID（外键 → stores.id）
  - `headquarters_id`：发布总部ID（外键 → users.id，role_type=1）
  - `latitude`：任务地点纬度（用于LBS推送）
  - `longitude`：任务地点经度
  - `status`：任务状态（0=待接单, 1=进行中, 2=已完成, 3=已取消）
  - `deadline`：任务截止时间
  - `min_rating_required`：最低用户评级要求（默认4，只推送给4星以上用户）
  - `reward_amount`：任务奖励金额（优惠券金额）
  - `deleted_at`：软删除时间
  - `created_at`：发布时间
  - `updated_at`：更新时间
- **索引**：`store_id`, `headquarters_id`, `status`, `latitude/longitude`, `created_at`

#### 2.3 task_acceptance（任务接单表）- 方案3
- **功能**：记录用户接单信息，管理任务接单流程
- **关键字段**：
  - `id`：主键
  - `task_id`：任务ID（外键 → tasks.id）
  - `user_id`：接单用户ID（外键 → users.id，role_type=2）
  - `status`：接单状态（0=已接单, 1=已完成, 2=已取消, 3=超时）
  - `accepted_at`：接单时间
  - `completed_at`：完成时间（可为NULL）
  - `deleted_at`：软删除时间
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`task_id`, `user_id`, `status`
- **唯一约束**：`(task_id, user_id)` - 一个用户对一个任务只能接一次

#### 2.4 task_submissions（暗访任务提交表）
- **功能**：记录用户完成暗访任务后提交的音视频和AI分析结果
- **关键字段**：
  - `id`：主键
  - `task_id`：任务ID（外键 → tasks.id）
  - `task_acceptance_id`：接单记录ID（外键 → task_acceptance.id）
  - `user_id`：提交用户ID（外键 → users.id，role_type=2）
  - `audio_url`：音频文件URL（存储在COS）
  - `video_url`：视频文件URL（存储在COS，可选）
  - `file_size`：文件大小（字节）
  - `duration`：音视频时长（秒）
  - `original_filename`：原始文件名
  - `ai_analysis_summary`：AI分析总括（TEXT）
  - `ai_analysis_detail`：AI分析详细内容（TEXT，JSON格式）
  - `ai_score`：AI评分（0-100分）
  - `status`：审核状态（0=待审核, 1=已审核, 2=已驳回）
  - `deleted_at`：软删除时间
  - `created_at`：提交时间
  - `updated_at`：更新时间
- **索引**：`task_id`, `user_id`, `task_acceptance_id`, `status`, `created_at`

#### 2.5 task_reviews（暗访反馈表/任务审核表）- 方案A
- **功能**：记录完整的审核流程链（AI分析、总部审核、店长整改、第三方裁决）
- **关键字段**：
  - `id`：主键
  - `task_submission_id`：任务提交ID（外键 → task_submissions.id）
  - `type`：反馈类型（1=暗访者提交/AI分析, 2=总部审核, 3=店长整改, 4=第三方裁决）
  - `reviewer_id`：审核人ID（外键 → users.id，根据type对应不同角色）
  - `content`：反馈内容/评语（TEXT）
  - `rectification_standard`：整改标准（TEXT，总部审核时填写）
  - `before_photo_urls`：整改前照片URLs（JSON数组，店长整改时使用）
  - `after_photo_urls`：整改后照片URLs（JSON数组，店长整改时使用）
  - `is_within_72h`：是否在72小时内完成整改（BOOLEAN，店长整改时使用）
  - `review_status`：审核状态（0=待审核, 1=已通过, 2=需修改, 3=已驳回）
  - `score`：评分（如果修改评分，存储新评分）
  - `deleted_at`：软删除时间
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`task_submission_id`, `type`, `reviewer_id`, `review_status`, `created_at`

---

### 3. 用户（匿名众测员）相关表

#### 3.1 feedbacks（自发点评表）
- **功能**：用户自发反馈，非任务性质（可包含对店铺、菜品的评价）
- **关键字段**：
  - `id`：主键
  - `store_id`：关联店铺ID（外键 → stores.id）
  - `user_id`：评价用户ID（外键 → users.id，role_type=2）
  - `content`：点评内容（TEXT，可包含对某菜品的评价）
  - `product_name`：菜品名称（可选，如果评价具体菜品）
  - `image_urls`：图片URLs（JSON数组，可选）
  - `video_url`：视频URL（可选）
  - `rating`：用户自主评分（1-5星）
  - `deleted_at`：软删除时间
  - `created_at`：点评时间
  - `updated_at`：更新时间
- **索引**：`store_id`, `user_id`, `rating`, `created_at`
- **说明**：通过 `content` 和 `product_name` 字段可以实现对菜品的评价，无需单独的菜品表

#### 3.2 coupons（优惠券表）
- **功能**：奖励机制，用户完成任务获得的优惠券/代金券
- **关键字段**：
  - `id`：主键
  - `user_id`：用户ID（外键 → users.id）
  - `code`：优惠券码（唯一）
  - `type`：优惠券类型（1=优惠券/折扣, 2=代金券/现金）
  - `discount`：折扣（0.0-1.0，type=1时使用）
  - `amount`：金额（元，type=2时使用）
  - `min_order_amount`：最低消费金额（使用条件）
  - `valid_from`：有效期开始时间
  - `valid_until`：有效期结束时间
  - `status`：使用状态（0=未使用, 1=已使用, 2=已过期）
  - `used_at`：使用时间（可为NULL）
  - `used_store_id`：使用店铺ID（可为NULL）
  - `source`：获得方式（1=完成任务, 2=系统赠送）
  - `related_task_id`：关联任务ID（如果是完成任务获得，可为NULL）
  - `deleted_at`：软删除时间
  - `created_at`：获得时间
  - `updated_at`：更新时间
- **索引**：`user_id`, `code`, `status`, `valid_until`, `created_at`

#### 3.3 task_notifications（任务推送记录表）
- **功能**：记录系统向哪些用户推送了哪些任务，用于优化推送逻辑
- **关键字段**：
  - `id`：主键
  - `task_id`：任务ID（外键 → tasks.id）
  - `user_id`：被推送用户ID（外键 → users.id，role_type=2）
  - `push_time`：推送时间
  - `distance`：用户与任务的距离（公里，用于推送策略优化）
  - `is_read`：是否已查看（0=未查看, 1=已查看）
  - `is_accepted`：是否接单（0=未接单, 1=已接单）
  - `read_at`：查看时间（可为NULL）
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`task_id`, `user_id`, `push_time`, `is_accepted`
- **说明**：后台可以通过这个表分析推送效果，优化推送策略（比如哪些距离、哪些用户评级响应率高）

---

### 4. 店长相关表

**说明**：店长的整改记录已集成到 `task_reviews` 表中（type=3），无需单独的表。如果需要更详细的整改记录，可以在 `task_reviews` 中通过 `type=3` 筛选。

---

### 5. 第三方质检相关表

#### 5.1 appeals（申诉表）
- **功能**：记录店长申诉和第三方质检的公平裁决
- **关键字段**：
  - `id`：主键
  - `task_submission_id`：任务提交ID（外键 → task_submissions.id）
  - `store_id`：店铺ID（外键 → stores.id）
  - `appealer_id`：申诉店长ID（外键 → users.id，role_type=3）
  - `inspector_id`：裁决第三方质检ID（外键 → users.id，role_type=4，可为NULL）
  - `appeal_reason`：申诉理由（TEXT）
  - `appeal_evidence`：申诉证据（TEXT或JSON，可包含图片URLs）
  - `status`：申诉状态（0=待处理, 1=处理中, 2=已裁决-维持原判, 3=已裁决-修改评分, 4=已裁决-撤销评价）
  - `original_score`：原始评分（申诉时的评分）
  - `adjusted_score`：调整后评分（如果裁决是修改评分，存储新评分）
  - `verdict`：裁决说明（TEXT，第三方质检填写）
  - `appealed_at`：申诉时间
  - `verdict_at`：裁决时间（可为NULL）
  - `deleted_at`：软删除时间
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`task_submission_id`, `store_id`, `appealer_id`, `inspector_id`, `status`, `appealed_at`
- **说明**：一个任务提交只能有一个申诉记录（或0个，如果店长无异议）

---

### 6. 统计分析相关表

#### 6.1 resilience_index（服务韧性指数表）
- **功能**：每月计算一次门店的服务韧性指数，直接影响门店加盟评级
- **关键字段**：
  - `id`：主键
  - `store_id`：店铺ID（外键 → stores.id）
  - `calculation_month`：计算月份（格式：YYYY-MM，如"2024-01"）
  - `positive_rate`：好评率（0.0-1.0，权重40%）
  - `rectification_timeliness_rate`：整改及时率（0.0-1.0，72小时内完成的比例，权重30%）
  - `rectification_quality_improvement`：整改质量提升度（0.0-1.0，整改后再次评测的分数提升，权重30%）
  - `comprehensive_index`：综合指数（计算后的最终分数，0-100分）
  - `rank`：排名（当月所有店铺中的排名）
  - `calculated_at`：计算时间
  - `deleted_at`：软删除时间
  - `created_at`：创建时间
  - `updated_at`：更新时间
- **索引**：`store_id`, `calculation_month`, `comprehensive_index`, `rank`
- **唯一约束**：`(store_id, calculation_month)` - 一个店铺一个月只有一条记录

---

## 完整表列表总结

### 核心表（11张）
1. ✅ `users` - 用户表（四级角色统一管理）
2. ✅ `user_rating_history` - 用户评级历史表
3. ✅ `stores` - 店铺表
4. ✅ `tasks` - 暗访任务表
5. ✅ `task_acceptance` - 任务接单表（方案3）
6. ✅ `task_submissions` - 任务提交表（音视频+AI分析）
7. ✅ `task_reviews` - 反馈表（方案A，type区分）
8. ✅ `feedbacks` - 自发点评表（可包含菜品评价）
9. ✅ `coupons` - 优惠券表
10. ✅ `task_notifications` - 任务推送记录表（优化推送逻辑）
11. ✅ `appeals` - 申诉表（店长申诉+第三方裁决）
12. ✅ `resilience_index` - 服务韧性指数表

### 已排除的表
- ❌ `products` - 商品表（不需要，商品评价通过feedbacks表实现）
- ❌ `product_feedbacks` - 商品评论表（不需要）
- ❌ `rectification_records` - 整改记录表（已集成到task_reviews表）

## 表关系图（ER关系）

```
users (1) ──< (N) stores (总部注册店铺)
users (1) ──< (N) tasks (总部发布任务)
users (1) ──< (N) task_acceptance (用户接单)
users (1) ──< (N) task_submissions (用户提交任务)
users (1) ──< (N) task_reviews (审核人：总部/店长/第三方)
users (1) ──< (N) feedbacks (用户自发点评)
users (1) ──< (N) coupons (用户获得优惠券)
users (1) ──< (N) task_notifications (被推送用户)
users (1) ──< (N) appeals (申诉店长/裁决第三方)
users (1) ──< (N) user_rating_history (用户评级历史)

stores (1) ──< (N) tasks (店铺的任务)
stores (1) ──< (N) feedbacks (店铺的点评)
stores (1) ──< (N) appeals (店铺的申诉)
stores (1) ──< (N) resilience_index (店铺的月度指数)

tasks (1) ──< (N) task_acceptance (一个任务可被多个用户尝试接)
tasks (1) ──< (N) task_submissions (一个任务可能有多个用户提交)
tasks (1) ──< (N) task_notifications (一个任务推送给多个用户)

task_acceptance (1) ──< (0-1) task_submissions (一个接单记录对应一个提交)

task_submissions (1) ──< (N) task_reviews (一个提交有多个审核环节：AI→总部→店长→第三方)
task_submissions (1) ──< (0-1) appeals (一个提交可能有0或1个申诉)
```

## 数据库设计规范

### 字段命名规范
- 使用小写字母和下划线（snake_case）
- 主键统一命名为 `id`
- 外键命名为 `表名_id`（如 `user_id`, `store_id`）
- 布尔字段使用 `is_` 前缀（如 `is_read`, `is_within_72h`）
- 时间字段使用 `_at` 后缀（如 `created_at`, `updated_at`）

### 数据类型规范
- **ID字段**：`BIGINT UNSIGNED` 或 `INT UNSIGNED`（主键自增）
- **文本字段**：
  - 短文本（如标题、名称）：`VARCHAR(255)`
  - 长文本（如内容、描述）：`TEXT` 或 `LONGTEXT`
  - JSON数据：`JSON` 类型（MySQL 5.7+）
- **数值字段**：
  - 评分、金额：`DECIMAL(5,2)` 或 `FLOAT`
  - 状态、类型：`TINYINT` 或 `SMALLINT`
  - 经纬度：`DECIMAL(10,7)`
- **时间字段**：`DATETIME` 或 `TIMESTAMP`
- **布尔字段**：`TINYINT(1)`（0=false, 1=true）
- **URL字段**：`VARCHAR(500)` 或 `TEXT`（COS URL可能较长）

### 软删除机制
- 所有表添加 `deleted_at DATETIME NULL` 字段
- `NULL` 表示未删除，有值表示删除时间
- 查询时默认过滤 `WHERE deleted_at IS NULL`
- 支持回收站功能：可恢复（设置 `deleted_at=NULL`）或彻底删除

### 审计字段
- 所有表添加：
  - `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` - 创建时间
  - `updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` - 更新时间

### 索引策略（已在各表设计中标注）

#### 主键索引
- 所有表的 `id` 字段作为主键，自动创建主键索引

#### 外键索引
- 所有外键字段创建普通索引（提高JOIN查询性能）

#### 查询索引
- 经常用于WHERE条件的字段：`status`, `role_type`, `rating` 等
- 经常用于排序的字段：`created_at`, `updated_at`
- 组合查询：如 `(task_id, user_id)` 组合索引

#### 唯一索引
- 防止重复数据：如 `coupons.code`（优惠券码唯一）
- 业务唯一性：如 `(store_id, calculation_month)`（一个月一个店铺只有一条指数记录）

### 字符集和排序规则
- 数据库级：`utf8mb4` / `utf8mb4_unicode_ci`
- 表级：继承数据库设置
- 字段级：文本字段继承表设置

## database.sql 文件说明

### 文件定位
- **作用**：快速建表工具，一键创建所有表结构
- **使用场景**：
  - 云服务器部署时执行
  - 本地开发环境初始化
  - 数据库重置和重建

### SQL文件结构
```sql
-- 1. 设置字符集和排序规则
-- 2. 删除已存在的表（如果存在，开发阶段使用）
-- 3. 创建表结构（包含所有字段、主键、外键、索引）
-- 4. 插入初始数据（可选，如默认管理员账号）
```

### 执行方式
```bash
# 在云服务器上执行
sudo mysql
USE food_rating;
source /path/to/database/database.sql;
```

