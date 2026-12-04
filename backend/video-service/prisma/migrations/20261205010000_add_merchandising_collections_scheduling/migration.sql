-- AlterTable Series: hero ordering & scheduled publishing
ALTER TABLE `Series`
    ADD COLUMN `heroOrder` INTEGER NULL,
    ADD COLUMN `publishStatus` ENUM('DRAFT', 'SCHEDULED', 'PUBLISHED') NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN `publishAt` DATETIME(3) NULL,
    ADD COLUMN `expireAt` DATETIME(3) NULL;

-- AlterTable Video: hero ordering & scheduled publishing
ALTER TABLE `Video`
    ADD COLUMN `heroOrder` INTEGER NULL,
    ADD COLUMN `publishStatus` ENUM('DRAFT', 'SCHEDULED', 'PUBLISHED') NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN `publishAt` DATETIME(3) NULL,
    ADD COLUMN `expireAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `Series_publishStatus_isFeatured_heroOrder_idx` ON `Series`(`publishStatus`, `isFeatured`, `heroOrder`);
CREATE INDEX `Video_publishStatus_isFeatured_heroOrder_idx` ON `Video`(`publishStatus`, `isFeatured`, `heroOrder`);

-- CreateTable Collection
CREATE TABLE `Collection` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `subtitle` VARCHAR(191) NULL,
    `badge` VARCHAR(191) NULL,
    `layout` VARCHAR(191) NOT NULL DEFAULT 'PORTRAIT',
    `displayOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `publishAt` DATETIME(3) NULL,
    `expireAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Collection_isActive_displayOrder_idx`(`isActive`, `displayOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable CollectionItem
CREATE TABLE `CollectionItem` (
    `id` VARCHAR(191) NOT NULL,
    `collectionId` VARCHAR(191) NOT NULL,
    `videoId` VARCHAR(191) NULL,
    `seriesId` VARCHAR(191) NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CollectionItem_collectionId_sortOrder_idx`(`collectionId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CollectionItem` ADD CONSTRAINT `CollectionItem_collectionId_fkey` FOREIGN KEY (`collectionId`) REFERENCES `Collection`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
