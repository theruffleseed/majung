-- CreateTable
CREATE TABLE "rooms" (
    "code" TEXT NOT NULL,
    "rulesetId" TEXT NOT NULL,
    "rulesetVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "guest_sessions" (
    "playerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handsPlayed" INTEGER NOT NULL DEFAULT 0,
    "handsWon" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "guest_sessions_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "hands" (
    "id" TEXT NOT NULL,
    "roomCode" TEXT NOT NULL,
    "rulesetId" TEXT NOT NULL,
    "rulesetVersion" TEXT NOT NULL,
    "seed" TEXT NOT NULL,
    "handNumber" INTEGER NOT NULL,
    "roundWind" TEXT NOT NULL,
    "dealerSeat" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "winnerSeat" INTEGER,
    "loserSeat" INTEGER,
    "source" TEXT,
    "rawFan" INTEGER,
    "paidFan" INTEGER,
    "fanItems" JSONB NOT NULL,
    "settlements" JSONB NOT NULL,
    "matchScores" INTEGER[],
    "matchComplete" BOOLEAN NOT NULL,
    "finishedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hand_players" (
    "id" TEXT NOT NULL,
    "handId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "hand_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" TEXT NOT NULL,
    "roomCode" TEXT NOT NULL,
    "rulesetId" TEXT NOT NULL,
    "rulesetVersion" TEXT NOT NULL,
    "seed" TEXT NOT NULL,
    "firstDealerSeat" INTEGER NOT NULL,
    "matchScores" INTEGER[],
    "winnerSeat" INTEGER,
    "finishedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_players" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "finalScore" INTEGER NOT NULL,
    "handsWon" INTEGER NOT NULL,

    CONSTRAINT "match_players_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "hands_roomCode_idx" ON "hands"("roomCode");

-- CreateIndex
CREATE INDEX "hand_players_handId_idx" ON "hand_players"("handId");

-- CreateIndex
CREATE INDEX "matches_roomCode_idx" ON "matches"("roomCode");

-- CreateIndex
CREATE INDEX "match_players_matchId_idx" ON "match_players"("matchId");

-- AddForeignKey
ALTER TABLE "hand_players" ADD CONSTRAINT "hand_players_handId_fkey" FOREIGN KEY ("handId") REFERENCES "hands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

