-- Who caused a notification (actor avatars). Nullable: older rows have no actor.
ALTER TABLE "Notification" ADD COLUMN "actorId" TEXT;

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
