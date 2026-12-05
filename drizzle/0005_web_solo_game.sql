CREATE TYPE "public"."played_on" AS ENUM('discord', 'web');--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "guild_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "channel_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "played_on" "played_on" DEFAULT 'discord' NOT NULL;