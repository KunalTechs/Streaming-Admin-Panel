-- CreateTable Series
CREATE TABLE `Series` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `thumbnailUrl` VARCHAR(191) NULL,
    `tags` JSON NULL,
    `categoryId` VARCHAR(191) NULL,
    `isFeatured` BOOLEAN NOT NULL DEFAULT false,
    `authorId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Series_authorId_idx`(`authorId`),
    INDEX `Series_categoryId_idx`(`categoryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey Series -> Admin
ALTER TABLE `Series` ADD CONSTRAINT `Series_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `Admin`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable Video
ALTER TABLE `Video`
    ADD COLUMN `contentType` ENUM('MOVIE', 'SERIES', 'TRAILER') NOT NULL DEFAULT 'MOVIE',
    ADD COLUMN `isFeatured` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `durationLabel` VARCHAR(191) NULL,
    ADD COLUMN `seriesId` VARCHAR(191) NULL,
    ADD COLUMN `seasonNumber` INTEGER NULL,
    ADD COLUMN `episodeNumber` INTEGER NULL;

-- CreateIndex
CREATE INDEX `Video_contentType_idx` ON `Video`(`contentType`);
CREATE INDEX `Video_seriesId_seasonNumber_episodeNumber_idx` ON `Video`(`seriesId`, `seasonNumber`, `episodeNumber`);

-- AddForeignKey Video -> Series
ALTER TABLE `Video` ADD CONSTRAINT `Video_seriesId_fkey` FOREIGN KEY (`seriesId`) REFERENCES `Series`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
