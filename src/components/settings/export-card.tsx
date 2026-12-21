import { Download, FolderArchive } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ExportCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FolderArchive aria-hidden className="text-muted-foreground size-4" />
          Export
        </CardTitle>
        <CardDescription>
          Everything as Markdown files in a .zip: one file per day (notes and daily log), every
          report, and your action items. Readable without this app, so it doubles as a backup.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" nativeButton={false} render={<a href="/api/export" download />}>
          <Download aria-hidden />
          Download everything
        </Button>
      </CardContent>
    </Card>
  );
}
