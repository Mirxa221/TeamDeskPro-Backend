/*
  Warnings:

  - You are about to drop the column `superAdminId` on the `organization` table. All the data in the column will be lost.
  - You are about to drop the column `departmentId` on the `task` table. All the data in the column will be lost.
  - You are about to drop the column `tags` on the `task` table. All the data in the column will be lost.
  - You are about to drop the column `isVerified` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `location` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `otp` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `otpExpires` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `phone` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `skills` on the `user` table. All the data in the column will be lost.
  - You are about to alter the column `role` on the `user` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(4))` to `Enum(EnumId(0))`.
  - You are about to drop the `department` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `departmentmember` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `teaminvitation` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `ownerId` to the `Organization` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE `department` DROP FOREIGN KEY `Department_organizationId_fkey`;

-- DropForeignKey
ALTER TABLE `departmentmember` DROP FOREIGN KEY `DepartmentMember_departmentId_fkey`;

-- DropForeignKey
ALTER TABLE `departmentmember` DROP FOREIGN KEY `DepartmentMember_userId_fkey`;

-- DropForeignKey
ALTER TABLE `organization` DROP FOREIGN KEY `Organization_superAdminId_fkey`;

-- DropForeignKey
ALTER TABLE `task` DROP FOREIGN KEY `Task_departmentId_fkey`;

-- DropForeignKey
ALTER TABLE `teaminvitation` DROP FOREIGN KEY `TeamInvitation_departmentId_fkey`;

-- DropForeignKey
ALTER TABLE `teaminvitation` DROP FOREIGN KEY `TeamInvitation_invitedBy_fkey`;

-- DropForeignKey
ALTER TABLE `teaminvitation` DROP FOREIGN KEY `TeamInvitation_organizationId_fkey`;

-- AlterTable
ALTER TABLE `organization` DROP COLUMN `superAdminId`,
    ADD COLUMN `ownerId` INTEGER NOT NULL;

-- AlterTable
ALTER TABLE `task` DROP COLUMN `departmentId`,
    DROP COLUMN `tags`;

-- AlterTable
ALTER TABLE `user` DROP COLUMN `isVerified`,
    DROP COLUMN `location`,
    DROP COLUMN `otp`,
    DROP COLUMN `otpExpires`,
    DROP COLUMN `phone`,
    DROP COLUMN `skills`,
    MODIFY `role` ENUM('MANAGER', 'STAFF') NOT NULL DEFAULT 'STAFF';

-- DropTable
DROP TABLE `department`;

-- DropTable
DROP TABLE `departmentmember`;

-- DropTable
DROP TABLE `teaminvitation`;

-- AddForeignKey
ALTER TABLE `Organization` ADD CONSTRAINT `Organization_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
