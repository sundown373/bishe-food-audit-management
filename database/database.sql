DROP DATABASE IF EXISTS food_rating;
CREATE DATABASE IF NOT EXISTS food_rating DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE food_rating;

-- ============================================
-- 连锁餐饮业匿名众测平台 - 数据库建表脚本
-- ============================================

-- 设置字符集和外键检查
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================
-- 1. 用户相关表
-- ============================================

-- 1.1 用户表（users）
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `wechat_openid` VARCHAR(100) NOT NULL,
  `role_type` TINYINT NOT NULL DEFAULT 2,
  `nickname` VARCHAR(50) DEFAULT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `avatar_url` VARCHAR(500) DEFAULT NULL,
  `address` VARCHAR(255) DEFAULT NULL COMMENT '常驻地址/所在地区（店长填写便于总部指派参考）',
  `rating` TINYINT NOT NULL DEFAULT 3,
  `status` TINYINT NOT NULL DEFAULT 1,
  `last_login_at` DATETIME DEFAULT NULL,
  `last_latitude` DECIMAL(10, 7) DEFAULT NULL COMMENT '最后上报纬度',
  `last_longitude` DECIMAL(10, 7) DEFAULT NULL COMMENT '最后上报经度',
  `last_location_at` DATETIME DEFAULT NULL COMMENT '最后位置更新时间',
  `max_accept_distance` INT UNSIGNED DEFAULT NULL COMMENT '最大接受任务距离(米)，NULL表示使用默认',
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_wechat_openid` (`wechat_openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1.2 用户评级历史表（user_rating_history）
DROP TABLE IF EXISTS `user_rating_history`;
CREATE TABLE `user_rating_history` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `old_rating` TINYINT DEFAULT NULL,
  `new_rating` TINYINT NOT NULL,
  `change_reason` VARCHAR(255) DEFAULT NULL,
  `related_task_id` BIGINT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_rating_history_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1.3 用户画像表（user_profile）
DROP TABLE IF EXISTS `user_profile`;
CREATE TABLE `user_profile` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `identity_verified` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否实名认证',
  `age_range` VARCHAR(20) DEFAULT NULL COMMENT '年龄段',
  `occupation` VARCHAR(50) DEFAULT NULL COMMENT '职业',
  `foodie_level` TINYINT UNSIGNED DEFAULT NULL COMMENT '吃货等级',
  `verified_store_types` JSON DEFAULT NULL COMMENT '认证可检查的门店类型',
  `current_latitude` DECIMAL(10, 7) DEFAULT NULL,
  `current_longitude` DECIMAL(10, 7) DEFAULT NULL,
  `work_latitude` DECIMAL(10, 7) DEFAULT NULL,
  `work_longitude` DECIMAL(10, 7) DEFAULT NULL,
  `home_latitude` DECIMAL(10, 7) DEFAULT NULL,
  `home_longitude` DECIMAL(10, 7) DEFAULT NULL,
  `frequent_business_districts` JSON DEFAULT NULL COMMENT '常驻商圈',
  `last_activity_at` DATETIME DEFAULT NULL COMMENT '最后活跃时间',
  `tasks_today` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '今日已接任务数',
  `tasks_week` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '本周已接任务数',
  `tasks_total` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '累计接单数',
  `tasks_completed` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '累计完成数',
  `tasks_pushed` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '累计被推送任务数',
  `sum_completion_minutes` BIGINT UNSIGNED DEFAULT NULL COMMENT '完成时长累计(分钟)',
  `count_completion_tasks` INT UNSIGNED NOT NULL DEFAULT 0,
  `sum_response_minutes` BIGINT UNSIGNED DEFAULT NULL COMMENT '响应时长累计(分钟)',
  `count_response_events` INT UNSIGNED NOT NULL DEFAULT 0,
  `acceptance_rate` DECIMAL(5, 4) DEFAULT NULL COMMENT '任务接受率',
  `completion_rate` DECIMAL(5, 4) DEFAULT NULL COMMENT '任务完成率',
  `avg_completion_minutes` INT UNSIGNED DEFAULT NULL,
  `avg_response_minutes` INT UNSIGNED DEFAULT NULL,
  `ai_score_sum` DECIMAL(12, 2) DEFAULT NULL,
  `ai_score_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `current_rating` TINYINT UNSIGNED DEFAULT NULL,
  `rating_trend` VARCHAR(10) DEFAULT NULL COMMENT 'up/stable/down',
  `avg_ai_score` DECIMAL(5, 2) DEFAULT NULL,
  `preferred_time_slots` JSON DEFAULT NULL,
  `preferred_price_ranges` JSON DEFAULT NULL,
  `cuisine_preferences` JSON DEFAULT NULL,
  `available_now` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '当前是否可接单',
  `available_until` DATETIME DEFAULT NULL,
  `max_task_distance` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_available_rating` (`available_now`, `current_rating`),
  KEY `idx_location_activity` (`current_rating`, `last_activity_at`),
  CONSTRAINT `fk_profile_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户画像';

-- 1.4 用户时空行为表（user_mobility_pattern）
DROP TABLE IF EXISTS `user_mobility_pattern`;
CREATE TABLE `user_mobility_pattern` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `date` DATE NOT NULL COMMENT '日期',
  `time_slot` VARCHAR(20) NOT NULL COMMENT '时段: 早餐/午餐/下午茶/晚餐/夜宵',
  `center_latitude` DECIMAL(10, 7) NOT NULL,
  `center_longitude` DECIMAL(10, 7) NOT NULL,
  `radius_m` INT UNSIGNED DEFAULT NULL COMMENT '活动半径(米)',
  `frequency` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '该时段活动频次',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_date_slot` (`user_id`, `date`, `time_slot`),
  CONSTRAINT `fk_mobility_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户时空行为';

-- 1.5 用户贡献度汇总表（user_impact_score）
DROP TABLE IF EXISTS `user_impact_score`;
CREATE TABLE `user_impact_score` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `issues_identified` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '发现问题总数',
  `issues_fixed` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '已整改问题数',
  `high_severity_issues` INT UNSIGNED NOT NULL DEFAULT 0,
  `sum_fix_time_hours` DECIMAL(12, 2) DEFAULT NULL COMMENT '整改时长累计(小时)',
  `count_fix_events` INT UNSIGNED NOT NULL DEFAULT 0,
  `store_fix_rate` DECIMAL(5, 4) DEFAULT NULL COMMENT '门店整改率',
  `avg_fix_time` DECIMAL(10, 2) DEFAULT NULL COMMENT '平均整改时长',
  `impact_ranking` INT UNSIGNED DEFAULT NULL,
  `monthly_score` JSON DEFAULT NULL COMMENT '每月服务韧性指数贡献',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_impact_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户贡献度汇总';

-- ============================================
-- 2. 总部相关表
-- ============================================

-- 2.1 店铺表（stores）
DROP TABLE IF EXISTS `stores`;
CREATE TABLE `stores` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `detail_address` VARCHAR(500) DEFAULT NULL,
  `latitude` DECIMAL(10, 7) NOT NULL,
  `longitude` DECIMAL(10, 7) NOT NULL,
  `headquarters_id` BIGINT UNSIGNED NOT NULL,
  `manager_id` BIGINT UNSIGNED DEFAULT NULL,
  `status` TINYINT NOT NULL DEFAULT 1,
  `phone` VARCHAR(20) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `business_hours` VARCHAR(255) DEFAULT NULL COMMENT '营业时间段，如 09:00-22:00 或 周一至周日 09:00-22:00',
  `cuisine` JSON DEFAULT NULL COMMENT '菜系/口味列表，如 ["川菜","粤菜","赣菜","偏辣"]',
  `signature_dishes` JSON DEFAULT NULL COMMENT '特色菜列表，如 ["宫保鸡丁","鱼香肉丝"]',
  `image_urls` JSON DEFAULT NULL COMMENT '店铺图片URL列表',
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_headquarters_id` (`headquarters_id`),
  KEY `idx_manager_id` (`manager_id`),
  CONSTRAINT `fk_store_headquarters` FOREIGN KEY (`headquarters_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_store_manager` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 店铺 status：0=关闭, 1=正常, 2=停业, 3=营业整改（总部审核时设置，无需改表结构）
-- 若已有 stores 表且无新字段，可执行以下迁移（按需执行一次）：MODIFY ADD
-- ALTER TABLE `stores` ADD COLUMN `business_hours` VARCHAR(255) DEFAULT NULL COMMENT '营业时间段' AFTER `description`;
-- ALTER TABLE `stores` ADD COLUMN `cuisine` JSON DEFAULT NULL COMMENT '菜系/口味列表' AFTER `business_hours`;
-- ALTER TABLE `stores` ADD COLUMN `signature_dishes` JSON DEFAULT NULL COMMENT '特色菜列表' AFTER `cuisine`;

-- 2.2 暗访任务表（tasks）
DROP TABLE IF EXISTS `tasks`;
CREATE TABLE `tasks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `store_id` BIGINT UNSIGNED NOT NULL,
  `headquarters_id` BIGINT UNSIGNED NOT NULL,
  `latitude` DECIMAL(10, 7) NOT NULL,
  `longitude` DECIMAL(10, 7) NOT NULL,
  `status` TINYINT NOT NULL DEFAULT 0,
  `deadline` DATETIME DEFAULT NULL,
  `min_rating_required` TINYINT NOT NULL DEFAULT 4,
  `reward_amount` DECIMAL(10, 2) DEFAULT 0.00,
  `max_acceptances` INT UNSIGNED DEFAULT NULL COMMENT '最大接单人数，NULL或0表示不限制',
  `accepting_stopped` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否已停止接单：0=否，1=是',
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_store_id` (`store_id`),
  KEY `idx_headquarters_id` (`headquarters_id`),
  CONSTRAINT `fk_task_store` FOREIGN KEY (`store_id`) REFERENCES `stores` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_task_headquarters` FOREIGN KEY (`headquarters_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2.3 任务接单表（task_acceptance）
DROP TABLE IF EXISTS `task_acceptance`;
CREATE TABLE `task_acceptance` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `status` TINYINT NOT NULL DEFAULT 0,
  `accepted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `completed_at` DATETIME DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_task_user` (`task_id`, `user_id`),
  KEY `idx_task_id` (`task_id`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_acceptance_task` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_acceptance_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2.4 暗访任务提交表（task_submissions）
DROP TABLE IF EXISTS `task_submissions`;
CREATE TABLE `task_submissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `task_acceptance_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `audio_url` VARCHAR(500) DEFAULT NULL COMMENT '音频文件URL（可选，兼容录音方案）',
  `video_url` VARCHAR(500) DEFAULT NULL COMMENT '单个视频文件URL（可选，早期字段）',
  `file_size` BIGINT UNSIGNED DEFAULT NULL COMMENT '主文件大小（字节，可选）',
  `duration` INT UNSIGNED DEFAULT NULL COMMENT '主音视频时长（秒，可选）',
  `original_filename` VARCHAR(255) DEFAULT NULL COMMENT '主文件原始文件名（可选）',
  `image_urls` JSON DEFAULT NULL COMMENT '用户上传图片URL列表（JSON数组）',
  `video_urls` JSON DEFAULT NULL COMMENT '用户上传视频URL列表（JSON数组，多视频）',
  `user_comment` TEXT DEFAULT NULL COMMENT '用户主观文字点评（问卷后的开放式填空）',
  `rating_overall` DECIMAL(3, 2) DEFAULT NULL COMMENT '用户整体评分（1-5星，可含小数）',
  `rating_detail` JSON DEFAULT NULL COMMENT '问卷评分明细（多维度+小项的星级结果，JSON）',
  `ai_analysis_summary` TEXT DEFAULT NULL COMMENT 'AI综合分析总括（对应材料二概览）',
  `ai_analysis_detail` JSON DEFAULT NULL COMMENT 'AI分析详细与结构化结果（JSON，含材料二细项）',
  `ai_score` DECIMAL(5, 2) DEFAULT NULL COMMENT 'AI评分（0-100分，可选）',
  `task_quality_score` DECIMAL(5, 2) DEFAULT NULL COMMENT '本次任务完成质量分（0-100，结合AI一致性与素材充分度）',
  `task_quality_detail` JSON DEFAULT NULL COMMENT '任务质量明细（JSON，记录人机差异、素材情况等供复审使用）',
  `status` TINYINT NOT NULL DEFAULT 0,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_id` (`task_id`),
  KEY `idx_task_acceptance_id` (`task_acceptance_id`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_submission_task` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_submission_acceptance` FOREIGN KEY (`task_acceptance_id`) REFERENCES `task_acceptance` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_submission_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2.5 暗访反馈表/任务审核表（task_reviews）
DROP TABLE IF EXISTS `task_reviews`;
CREATE TABLE `task_reviews` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_submission_id` BIGINT UNSIGNED NOT NULL,
  `type` TINYINT NOT NULL,
  `reviewer_id` BIGINT UNSIGNED NOT NULL,
  `content` TEXT DEFAULT NULL,
  `rectification_standard` TEXT DEFAULT NULL,
  `before_photo_urls` JSON DEFAULT NULL,
  `after_photo_urls` JSON DEFAULT NULL,
  `is_within_72h` TINYINT(1) DEFAULT NULL,
  `review_status` TINYINT NOT NULL DEFAULT 0,
  `score` DECIMAL(5, 2) DEFAULT NULL,
  `issue_category` VARCHAR(50) DEFAULT NULL COMMENT '问题类别(服务/卫生/出品等)',
  `issue_severity` TINYINT UNSIGNED DEFAULT NULL COMMENT '严重程度1-5',
  `store_response_time` INT UNSIGNED DEFAULT NULL COMMENT '门店响应时间(小时)',
  `fix_quality_score` DECIMAL(5, 2) DEFAULT NULL COMMENT '整改质量评分',
  `cancelled_at` DATETIME DEFAULT NULL COMMENT '撤销时间；总部在申诉后决定取消整改时设置，该条需整改不再计入统计',
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_submission_id` (`task_submission_id`),
  CONSTRAINT `fk_review_submission` FOREIGN KEY (`task_submission_id`) REFERENCES `task_submissions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_review_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 3. 用户（匿名众测员）相关表
-- ============================================

-- 3.1 自发点评表（feedbacks）
DROP TABLE IF EXISTS `feedbacks`;
CREATE TABLE `feedbacks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `store_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `content` TEXT NOT NULL,
  `product_name` VARCHAR(100) DEFAULT NULL,
  `image_urls` JSON DEFAULT NULL,
  `video_url` VARCHAR(500) DEFAULT NULL,
  `rating` TINYINT NOT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_store_id` (`store_id`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_feedback_store` FOREIGN KEY (`store_id`) REFERENCES `stores` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_feedback_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3.2 优惠券表（coupons）
DROP TABLE IF EXISTS `coupons`;
CREATE TABLE `coupons` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `code` VARCHAR(50) NOT NULL,
  `type` TINYINT NOT NULL,
  `discount` DECIMAL(3, 2) DEFAULT NULL,
  `amount` DECIMAL(10, 2) DEFAULT NULL,
  `min_order_amount` DECIMAL(10, 2) DEFAULT 0.00,
  `valid_from` DATETIME NOT NULL,
  `valid_until` DATETIME NOT NULL,
  `status` TINYINT NOT NULL DEFAULT 0,
  `used_at` DATETIME DEFAULT NULL,
  `used_store_id` BIGINT UNSIGNED DEFAULT NULL,
  `source` TINYINT NOT NULL DEFAULT 1,
  `related_task_id` BIGINT UNSIGNED DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_coupon_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_coupon_store` FOREIGN KEY (`used_store_id`) REFERENCES `stores` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3.3 任务推送记录表（task_notifications）
DROP TABLE IF EXISTS `task_notifications`;
CREATE TABLE `task_notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `push_time` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `distance` DECIMAL(8, 2) DEFAULT NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `is_accepted` TINYINT(1) NOT NULL DEFAULT 0,
  `read_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_id` (`task_id`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_notification_task` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notification_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3.4 用户任务质量日志表（user_task_quality_log）
DROP TABLE IF EXISTS `user_task_quality_log`;
CREATE TABLE `user_task_quality_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '日志ID',
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '用户ID',
  `task_submission_id` BIGINT UNSIGNED NOT NULL COMMENT '任务提交ID',
  `task_quality_score` DECIMAL(5, 2) NOT NULL COMMENT '本次任务质量分（0-100）',
  `quality_level` VARCHAR(20) DEFAULT NULL COMMENT '质量等级：high/medium/low',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '记录时间',
  PRIMARY KEY (`id`),
  KEY `idx_user_quality` (`user_id`, `created_at`),
  KEY `idx_submission` (`task_submission_id`),
  CONSTRAINT `fk_quality_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_quality_submission` FOREIGN KEY (`task_submission_id`) REFERENCES `task_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户任务质量日志';

-- ============================================
-- 4. 第三方质检相关表
-- ============================================

-- 4.1 申诉表（appeals）
DROP TABLE IF EXISTS `appeals`;
CREATE TABLE `appeals` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_submission_id` BIGINT UNSIGNED NOT NULL,
  `store_id` BIGINT UNSIGNED NOT NULL,
  `appealer_id` BIGINT UNSIGNED NOT NULL,
  `inspector_id` BIGINT UNSIGNED DEFAULT NULL,
  `appeal_reason` TEXT NOT NULL,
  `appeal_evidence` JSON DEFAULT NULL,
  `status` TINYINT NOT NULL DEFAULT 0,
  `original_score` DECIMAL(5, 2) DEFAULT NULL,
  `adjusted_score` DECIMAL(5, 2) DEFAULT NULL,
  `verdict` TEXT DEFAULT NULL,
  `review_materials` JSON DEFAULT NULL COMMENT '第三方复查材料（JSON，如图片URLs、说明等）',
  `hq_decision` VARCHAR(30) DEFAULT NULL COMMENT '总部对申诉结果的决策：cancel_rectify=取消整改, uphold_rectify=维持整改',
  `hq_confirmed_at` DATETIME DEFAULT NULL COMMENT '总部确认时间',
  `appealed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `verdict_at` DATETIME DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_submission_id` (`task_submission_id`),
  KEY `idx_store_id` (`store_id`),
  KEY `idx_appealer_id` (`appealer_id`),
  CONSTRAINT `fk_appeal_submission` FOREIGN KEY (`task_submission_id`) REFERENCES `task_submissions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_appeal_store` FOREIGN KEY (`store_id`) REFERENCES `stores` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_appeal_appealer` FOREIGN KEY (`appealer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_appeal_inspector` FOREIGN KEY (`inspector_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 5. 统计分析相关表
-- ============================================

-- 5.1 服务韧性指数表（resilience_index）
DROP TABLE IF EXISTS `resilience_index`;
CREATE TABLE `resilience_index` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `store_id` BIGINT UNSIGNED NOT NULL,
  `calculation_month` VARCHAR(7) NOT NULL,
  `positive_rate` DECIMAL(5, 4) NOT NULL DEFAULT 0.0000,
  `rectification_timeliness_rate` DECIMAL(5, 4) NOT NULL DEFAULT 0.0000,
  `rectification_quality_improvement` DECIMAL(5, 4) NOT NULL DEFAULT 0.0000,
  `comprehensive_index` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  `rank` INT UNSIGNED DEFAULT NULL,
  `calculated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_store_month` (`store_id`, `calculation_month`),
  KEY `idx_store_id` (`store_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 6. 店长申请表（manager_applications）
-- ============================================
DROP TABLE IF EXISTS `manager_applications`;
CREATE TABLE `manager_applications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '申请人用户ID',
  `headquarters_id` BIGINT UNSIGNED NOT NULL COMMENT '申请加入的总部ID',
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '状态：0=待审批, 1=已通过, 2=已拒绝',
  `remark` VARCHAR(500) DEFAULT NULL COMMENT '申请备注（申请人填）',
  `review_remark` VARCHAR(500) DEFAULT NULL COMMENT '审批备注（总部填）',
  `reviewer_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '审批人（总部用户）ID',
  `reviewed_at` DATETIME DEFAULT NULL COMMENT '审批时间',
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_headquarters_status` (`headquarters_id`, `status`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `fk_ma_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ma_headquarters` FOREIGN KEY (`headquarters_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ma_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='店长申请表';

-- ============================================
-- 7. 店长消息表（manager_notifications）
-- 消息关联店铺；user_id 无店长时为空，指派店长后关联，撤销后留空
-- ============================================
DROP TABLE IF EXISTS `manager_notifications`;
CREATE TABLE `manager_notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联店长ID，无店长时为空；指派店长后关联，撤销后留空',
  `type` VARCHAR(30) NOT NULL COMMENT '类型：assign=指派, revoke=撤销, feedback=点评, rectify=需整改, pass=审核通过, appeal_result=申诉结果',
  `title` VARCHAR(200) NOT NULL DEFAULT '' COMMENT '标题',
  `content` TEXT COMMENT '正文摘要',
  `store_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联店铺ID',
  `task_submission_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联任务提交ID',
  `appeal_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联申诉ID',
  `is_read` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否已读 0=未读 1=已读',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_read` (`user_id`, `is_read`),
  KEY `idx_user_type` (`user_id`, `type`),
  KEY `idx_store_id` (`store_id`),
  CONSTRAINT `fk_mn_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mn_store` FOREIGN KEY (`store_id`) REFERENCES `stores` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_mn_submission` FOREIGN KEY (`task_submission_id`) REFERENCES `task_submissions` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_mn_appeal` FOREIGN KEY (`appeal_id`) REFERENCES `appeals` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='店长消息通知';

-- 恢复外键检查
SET FOREIGN_KEY_CHECKS = 1;

-- 若数据库已存在且 users 表无 address 列，可执行（执行一次即可）：
-- ALTER TABLE `users` ADD COLUMN `address` VARCHAR(255) DEFAULT NULL COMMENT '常驻地址/所在地区' AFTER `avatar_url`;

-- 若 manager_notifications 表已存在且 user_id 为 NOT NULL，可执行（执行一次即可）：
-- ALTER TABLE `manager_notifications` MODIFY COLUMN `user_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联店长ID，无店长时为空；指派店长后关联，撤销后留空';

-- 若 task_reviews 表已存在且无 cancelled_at 列，可执行（执行一次即可）：
-- ALTER TABLE `task_reviews` ADD COLUMN `cancelled_at` DATETIME DEFAULT NULL COMMENT '撤销时间；总部在申诉后决定取消整改时设置' AFTER `fix_quality_score`;

-- 若 appeals 表已存在且无以下列，可执行（执行一次即可）：
-- ALTER TABLE `appeals` ADD COLUMN `review_materials` JSON DEFAULT NULL COMMENT '第三方复查材料' AFTER `verdict`;
-- ALTER TABLE `appeals` ADD COLUMN `hq_decision` VARCHAR(30) DEFAULT NULL COMMENT '总部决策：cancel_rectify=取消整改, uphold_rectify=维持整改' AFTER `review_materials`;
-- ALTER TABLE `appeals` ADD COLUMN `hq_confirmed_at` DATETIME DEFAULT NULL COMMENT '总部确认时间' AFTER `hq_decision`;
