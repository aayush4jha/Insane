import { Card, CardContent } from "@/components/ui/card";
import { Construction } from "lucide-react";

export function Placeholder({ title, blurb }: { title: string; blurb: string }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      <Card>
        <CardContent className="py-16 text-center">
          <Construction className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <div className="font-medium">Coming soon</div>
          <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">{blurb}</p>
        </CardContent>
      </Card>
    </div>
  );
}
