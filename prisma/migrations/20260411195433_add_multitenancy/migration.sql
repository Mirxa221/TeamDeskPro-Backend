/*
  Warnings:

  - You are about to drop the column `managerId` on the `department` table. All the data in the column will be lost.
  - You are about to alter the column `role` on the `departmentmember` table. The data in that column could be lost. The data in that column will be cast from `VarChar(191)` to `Enum(EnumId(2))`.
  - You are about to alter the column `role` on the `teaminvitation` table. The data in that column could be lost. The data in that column will be cast from `VarChar(191)` to `Enum(EnumId(2))`.
  - You are about to alter the column `role` on the `user` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(2))` to `Enum(EnumId(0))`.
  - A unique constraint covering the columns `[name,organizationId]` on the table `Department` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `organizationId` to the `Department` table without a default value. This is not possible if the table is not empty.
  - Added the required column `departmentId` to the `Task` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `Task` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `TeamInvitation` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE `department` DROP FOREIGN KEY `Department_managerId_fkey`;

-- DropIndex
DROP INDEX `Department_name_key` ON `department`;

-- AlterTable
ALTER TABLE `department` DROP COLUMN `managerId`,
    ADD COLUMN `organizationId` INTEGER NOT NULL;

-- AlterTable
ALTER TABLE `departmentmember` MODIFY `role` ENUM('MANAGER', 'STAFF') NOT NULL DEFAULT 'STAFF';

-- AlterTable
ALTER TABLE `task` ADD COLUMN `departmentId` INTEGER NOT NULL,
    ADD COLUMN `organizationId` INTEGER NOT NULL;

-- AlterTable
ALTER TABLE `teaminvitation` ADD COLUMN `organizationId` INTEGER NOT NULL,
    MODIFY `role` ENUM('MANAGER', 'STAFF') NOT NULL;

-- AlterTable
ALTER TABLE `user` ADD COLUMN `organizationId` INTEGER NULL,
    MODIFY `role` ENUM('SUPERADMIN', 'USER') NOT NULL DEFAULT 'USER';

-- CreateTable
CREATE TABLE `Organization` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `superAdminId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Organization_slug_key`(`slug`),
    INDEX `Organization_slug_idx`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Department_organizationId_idx` ON `Department`(`organizationId`);

-- CreateIndex
CREATE UNIQUE INDEX `Department_name_organizationId_key` ON `Department`(`name`, `organizationId`);

-- CreateIndex
CREATE INDEX `DepartmentMember_userId_idx` ON `DepartmentMember`(`userId`);

-- CreateIndex
CREATE INDEX `Task_organizationId_idx` ON `Task`(`organizationId`);

-- CreateIndex
CREATE INDEX `Task_departmentId_idx` ON `Task`(`departmentId`);

-- CreateIndex
CREATE INDEX `TeamInvitation_organizationId_idx` ON `TeamInvitation`(`organizationId`);

-- CreateIndex
CREATE INDEX `User_organizationId_idx` ON `User`(`organizationId`);

-- AddForeignKey
ALTER TABLE `Organization` ADD CONSTRAINT `Organization_superAdminId_fkey` FOREIGN KEY (`superAdminId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Department` ADD CONSTRAINT `Department_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeamInvitation` ADD CONSTRAINT `TeamInvitation_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER TABLE `task` RENAME INDEX `Task_assignedToId_fkey` TO `Task_assignedToId_idx`;
