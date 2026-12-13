CREATE TYPE "public"."goal_horizon" AS ENUM('daily', 'weekly', 'monthly', 'yearly');--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "horizon" "goal_horizon" DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "target_date" date;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_parent_id_goals_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_user_horizon_idx" ON "goals" USING btree ("user_id","horizon","status");