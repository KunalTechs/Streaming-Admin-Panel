-- AlterTable Series: editorial metadata & backdrop artwork
ALTER TABLE `Series`
    ADD COLUMN `backdropUrl` VARCHAR(191) NULL,
    ADD COLUMN `releaseYear` INTEGER NULL,
    ADD COLUMN `maturityRating` VARCHAR(191) NOT NULL DEFAULT 'U/A 13+';

-- AlterTable Video: editorial metadata & transcoder telemetry specs
ALTER TABLE `Video`
    ADD COLUMN `releaseYear` INTEGER NULL,
    ADD COLUMN `maturityRating` VARCHAR(191) NOT NULL DEFAULT 'U/A 13+',
    ADD COLUMN `backdropUrl` VARCHAR(191) NULL,
    ADD COLUMN `durationSeconds` INTEGER NULL,
    ADD COLUMN `maxResolution` VARCHAR(191) NULL,
    ADD COLUMN `fps` INTEGER NULL,
    ADD COLUMN `audioLanguages` JSON NULL,
    ADD COLUMN `subtitleLanguages` JSON NULL,
    ADD COLUMN `isEncrypted` BOOLEAN NOT NULL DEFAULT false;
