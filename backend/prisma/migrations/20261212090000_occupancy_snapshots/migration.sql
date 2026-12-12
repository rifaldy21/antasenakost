-- CreateTable
CREATE TABLE "occupancy_snapshots" (
    "date" DATE NOT NULL,
    "property_id" UUID NOT NULL,
    "total" INTEGER NOT NULL,
    "occupied" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL,
    "available" INTEGER NOT NULL,
    "maintenance" INTEGER NOT NULL,
    "cleaning" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occupancy_snapshots_pkey" PRIMARY KEY ("date","property_id")
);

-- AddForeignKey
ALTER TABLE "occupancy_snapshots" ADD CONSTRAINT "occupancy_snapshots_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

