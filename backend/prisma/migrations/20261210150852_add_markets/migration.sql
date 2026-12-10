-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BetPick" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "betId" INTEGER NOT NULL,
    "matchId" TEXT NOT NULL,
    "league" TEXT NOT NULL,
    "homeTeam" TEXT NOT NULL,
    "awayTeam" TEXT NOT NULL,
    "market" TEXT NOT NULL DEFAULT 'h2h',
    "selection" TEXT NOT NULL,
    "point" REAL,
    "label" TEXT NOT NULL,
    "coef" REAL NOT NULL,
    "result" TEXT,
    CONSTRAINT "BetPick_betId_fkey" FOREIGN KEY ("betId") REFERENCES "Bet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BetPick" ("awayTeam", "betId", "coef", "homeTeam", "id", "label", "league", "matchId", "result", "selection") SELECT "awayTeam", "betId", "coef", "homeTeam", "id", "label", "league", "matchId", "result", "selection" FROM "BetPick";
DROP TABLE "BetPick";
ALTER TABLE "new_BetPick" RENAME TO "BetPick";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
