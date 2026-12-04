-- CreateEnum
CREATE TYPE "BoardLabel" AS ENUM ('PLANNING', 'IDEA', 'HEADS_UP', 'QUESTION', 'DECISION');

-- CreateEnum
CREATE TYPE "BoardTopicStatus" AS ENUM ('OPEN', 'RESOLVED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "BoardTopic" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "label" "BoardLabel" NOT NULL DEFAULT 'PLANNING',
    "status" "BoardTopicStatus" NOT NULL DEFAULT 'OPEN',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "decisionSummary" TEXT,
    "linkedIssueKeys" TEXT[],
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardReply" (
    "id" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "quotedReplyId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BoardTopic_orgId_activityAt_id_idx" ON "BoardTopic"("orgId", "activityAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BoardTopic_authorId_idempotencyKey_key" ON "BoardTopic"("authorId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "BoardReply_topicId_createdAt_id_idx" ON "BoardReply"("topicId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BoardReply_authorId_idempotencyKey_key" ON "BoardReply"("authorId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "BoardTopic" ADD CONSTRAINT "BoardTopic_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardTopic" ADD CONSTRAINT "BoardTopic_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardReply" ADD CONSTRAINT "BoardReply_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "BoardTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardReply" ADD CONSTRAINT "BoardReply_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
