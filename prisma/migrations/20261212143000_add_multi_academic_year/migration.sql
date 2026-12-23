-- CreateTable
CREATE TABLE `academic_years` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `start_date` DATETIME(3) NOT NULL,
    `end_date` DATETIME(3) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT false,
    `is_locked` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AcademicYear_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed default academic year 2026/2027 for existing data
INSERT INTO `academic_years` (`name`, `start_date`, `end_date`, `is_active`, `is_locked`, `created_at`, `updated_at`)
VALUES ('2026/2027', '2026-01-01 00:00:00.000', '2026-12-31 23:59:59.000', true, false, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));

SET @default_ay_id = (SELECT `id` FROM `academic_years` WHERE `name` = '2026/2027' LIMIT 1);

-- AlterTable user (nullable preferences & session tracking)
ALTER TABLE `user`
    ADD COLUMN `selected_academic_year_id` INTEGER NULL,
    ADD COLUMN `login_session_id` VARCHAR(191) NULL,
    ADD COLUMN `academic_year_selected_session_id` VARCHAR(191) NULL;

-- AlterTable students (add nullable first, backfill, then NOT NULL)
ALTER TABLE `students` ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `students` SET `academic_year_id` = @default_ay_id WHERE `academic_year_id` IS NULL;
ALTER TABLE `students` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;

-- AlterTable test_schedules
ALTER TABLE `test_schedules` ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `test_schedules` SET `academic_year_id` = @default_ay_id WHERE `academic_year_id` IS NULL;
ALTER TABLE `test_schedules` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;

-- AlterTable student_ranking
ALTER TABLE `student_ranking` ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `student_ranking` sr
INNER JOIN `students` s ON sr.`id_student` = s.`id`
SET sr.`academic_year_id` = s.`academic_year_id`
WHERE sr.`academic_year_id` IS NULL;
ALTER TABLE `student_ranking` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;

-- AlterTable student_announcements
ALTER TABLE `student_announcements` ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `student_announcements` sa
INNER JOIN `students` s ON sa.`id_student` = s.`id`
SET sa.`academic_year_id` = s.`academic_year_id`
WHERE sa.`academic_year_id` IS NULL;
ALTER TABLE `student_announcements` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;

-- AlterTable major_quotas
ALTER TABLE `major_quotas` ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `major_quotas` SET `academic_year_id` = @default_ay_id WHERE `academic_year_id` IS NULL;
ALTER TABLE `major_quotas` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;
DROP INDEX `MajorQuota_jurusan_key` ON `major_quotas`;

-- AlterTable announcement_schedules
ALTER TABLE `announcement_schedules`
    MODIFY COLUMN `id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `academic_year_id` INTEGER NULL;
UPDATE `announcement_schedules` SET `academic_year_id` = @default_ay_id WHERE `academic_year_id` IS NULL;
ALTER TABLE `announcement_schedules` MODIFY COLUMN `academic_year_id` INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX `user_selected_academic_year_id_fkey` ON `user`(`selected_academic_year_id`);
CREATE INDEX `students_academic_year_id_fkey` ON `students`(`academic_year_id`);
CREATE UNIQUE INDEX `Students_academic_year_no_daftar_key` ON `students`(`academic_year_id`, `no_daftar`);
CREATE INDEX `test_schedules_academic_year_id_fkey` ON `test_schedules`(`academic_year_id`);
CREATE INDEX `student_ranking_academic_year_id_fkey` ON `student_ranking`(`academic_year_id`);
CREATE INDEX `student_announcements_academic_year_id_fkey` ON `student_announcements`(`academic_year_id`);
CREATE INDEX `major_quotas_academic_year_id_fkey` ON `major_quotas`(`academic_year_id`);
CREATE UNIQUE INDEX `MajorQuota_academic_year_jurusan_key` ON `major_quotas`(`academic_year_id`, `jurusan`);
CREATE UNIQUE INDEX `AnnouncementSchedule_academic_year_id_key` ON `announcement_schedules`(`academic_year_id`);

-- AddForeignKey
ALTER TABLE `user` ADD CONSTRAINT `user_selected_academic_year_id_fkey` FOREIGN KEY (`selected_academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `students` ADD CONSTRAINT `students_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `test_schedules` ADD CONSTRAINT `test_schedules_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `student_ranking` ADD CONSTRAINT `student_ranking_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `student_announcements` ADD CONSTRAINT `student_announcements_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `major_quotas` ADD CONSTRAINT `major_quotas_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `announcement_schedules` ADD CONSTRAINT `announcement_schedules_academic_year_id_fkey` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
