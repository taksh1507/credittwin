// Session-owned score history. Another session's entry looks exactly like a missing one.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { DEMO_SCORES } from "@/domain/demo";
import { BUREAU, byReportDate, type DataSet, type ScoreEntry, type scoreSchema } from "@/domain/scores";
import { db } from "./db";
import { ApiError } from "./http";

const MAX_ENTRIES = 120;
const notFound = () => new ApiError(404, "not_found", "That score entry was not found in this session.");
const duplicate = () =>
  new ApiError(409, "duplicate_date", "There is already an entry for that source and report date.", { reportDate: "An entry for this date exists" });

export async function listScores(sessionId: string): Promise<ScoreEntry[]> {
  const rows = await db.scoreEntry.findMany({ where: { sessionId } });
  return byReportDate(rows).map((r) => ({ id: r.id, dataSet: r.dataSet as DataSet, bureau: r.bureau, reportDate: r.reportDate, score: r.score }));
}

type Input = z.output<typeof scoreSchema>;

/** Creates an entry, or overwrites the same-date one only when the user asked to replace it. */
export async function createScore(sessionId: string, { replace, ...entry }: Input) {
  const key = { sessionId, dataSet: entry.dataSet, bureau: entry.bureau, reportDate: entry.reportDate };
  const existing = await db.scoreEntry.findUnique({ where: { sessionId_dataSet_bureau_reportDate: key } });
  if (existing) {
    // Sending the same entry twice (a retry) is not a conflict.
    if (existing.score === entry.score) return false;
    if (!replace) throw duplicate();
    await db.scoreEntry.update({ where: { id: existing.id }, data: { score: entry.score } });
    return false;
  }
  if ((await db.scoreEntry.count({ where: { sessionId } })) >= MAX_ENTRIES)
    throw new ApiError(429, "score_limit", "This session holds the most score entries it can.");
  try {
    await db.scoreEntry.create({ data: { sessionId, ...entry } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw duplicate();
    throw error;
  }
  return true;
}

export async function updateScore(sessionId: string, id: string, { replace, ...entry }: Input) {
  if (!z.uuid().safeParse(id).success) throw notFound();
  const current = await db.scoreEntry.findFirst({ where: { id, sessionId } });
  if (!current) throw notFound();
  const clash = await db.scoreEntry.findFirst({
    where: { sessionId, dataSet: current.dataSet, bureau: entry.bureau, reportDate: entry.reportDate, id: { not: id } },
  });
  if (clash && !replace) throw duplicate();
  await db.$transaction([
    ...(clash ? [db.scoreEntry.delete({ where: { id: clash.id } })] : []),
    db.scoreEntry.update({ where: { id }, data: { reportDate: entry.reportDate, score: entry.score, bureau: entry.bureau } }),
  ]);
}

export async function deleteScore(sessionId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw notFound();
  const { count } = await db.scoreEntry.deleteMany({ where: { id, sessionId } });
  if (!count) throw notFound();
}

export async function seedDemoScores(sessionId: string) {
  if (await db.scoreEntry.count({ where: { sessionId, dataSet: "demo" } })) return;
  await db.scoreEntry.createMany({
    data: DEMO_SCORES.map((s) => ({ sessionId, dataSet: "demo", bureau: BUREAU, ...s })),
    skipDuplicates: true,
  });
}
