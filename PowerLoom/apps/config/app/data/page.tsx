import { readLocalMongoSettings, readLocalSqlSettings, readReadAzureSettings, readReadSqlSettings } from "@powerloom/core";
import { DataTab } from "@/app/settings/DataTab";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// The databases agents may read for the vault: SQL, Cosmos DB and Mongo.
export default async function DataPage() {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Data" />;
  }

  return <DataTab current={current} readSql={await readReadSqlSettings(db, current)} localSql={await readLocalSqlSettings(db, current)} localMongo={await readLocalMongoSettings(db, current)} azure={await readReadAzureSettings(db, current)} />;
}
