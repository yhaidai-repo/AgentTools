import { readLocalMongoSettings, readLocalSqlSettings, readReadSqlSettings } from "@powerloom/core";
import { DataTab } from "@/app/settings/DataTab";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ drive?: string }>;

// What agents may read for the vault (databases, Google Drive and its Google account); ?drive= carries the line on how the Google sign-in went.
export default async function DataPage({ searchParams }: { searchParams: SearchParams }) {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Data" />;
  }

  const { drive } = await searchParams;

  return <DataTab db={db} current={current} readSql={await readReadSqlSettings(db, current)} localSql={await readLocalSqlSettings(db, current)} localMongo={await readLocalMongoSettings(db, current)} driveMessage={drive ?? null} />;
}
