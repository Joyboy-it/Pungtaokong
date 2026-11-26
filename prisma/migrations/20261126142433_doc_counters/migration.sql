-- CreateTable
CREATE TABLE "doc_counters" (
    "doc_type" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "doc_counters_pkey" PRIMARY KEY ("doc_type","year")
);
