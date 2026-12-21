"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { TimezoneSelect } from "@/components/settings/timezone-select";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { saveSettingsAction } from "@/server/actions/settings";
import type { SettingsInput } from "@/server/services/settings";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Field({
  label,
  hint,
  children,
  id,
}: {
  label: string;
  hint?: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-3 sm:items-center sm:gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </div>
      <div className="sm:col-span-2">{children}</div>
    </div>
  );
}

export function SettingsForm({
  initial,
  daysOff,
  privacy,
  usage,
  data,
  connections,
}: {
  initial: SettingsInput;
  daysOff: React.ReactNode;
  privacy: React.ReactNode;
  usage: React.ReactNode;
  data: React.ReactNode;
  connections: React.ReactNode;
}) {
  const ids = {
    timezone: useId(),
    reminder: useId(),
    standup: useId(),
    weeklyDay: useId(),
    weeklyTime: useId(),
    monthly: useId(),
    weekends: useId(),
    style: useId(),
    language: useId(),
  };
  const [tab, setTab] = useState("schedule");
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  function set<K extends keyof SettingsInput>(key: K, value: SettingsInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function save() {
    startTransition(async () => {
      const result = await saveSettingsAction(values);
      if (result.ok) toast.success("Settings saved");
      else toast.error(result.error);
    });
  }

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="gap-5">
      <TabsList
        aria-label="Settings sections"
        activateOnFocus={false}
        className="grid w-full grid-cols-3 gap-1 group-data-horizontal/tabs:h-auto sm:flex"
      >
        {[
          ["schedule", "Schedule"],
          ["writing", "Writing"],
          ["days-off", "Days off"],
          ["privacy", "Privacy"],
          ["usage", "AI usage"],
          ["data", "Data"],
          ["connections", "Connections"],
        ].map(([value, label]) => (
          <TabsTrigger key={value} value={value} className="h-9 px-3">
            {label}
            {dirty && (value === "schedule" || value === "writing") ? (
              <span className="bg-primary size-1.5 rounded-full" aria-label="Unsaved changes" />
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
      <form
        hidden={tab !== "schedule" && tab !== "writing"}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        className="space-y-6"
      >
        <TabsContent value="schedule" keepMounted>
          <Card>
            <CardHeader>
              <CardTitle>Reminders &amp; reports</CardTitle>
              <CardDescription>
                When the bot checks in. Changes apply within a minute.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 lg:grid-cols-2">
              <Field id={ids.timezone} label="Time zone">
                <TimezoneSelect
                  id={ids.timezone}
                  value={values.timezone}
                  onChange={(zone) => set("timezone", zone)}
                />
              </Field>
              <Field id={ids.reminder} label="Evening reminder" hint="Asks what else you did today">
                <Input
                  id={ids.reminder}
                  type="time"
                  value={values.reminderTime}
                  onChange={(e) => set("reminderTime", e.target.value)}
                  className="w-32"
                />
              </Field>
              <Field id={ids.standup} label="Morning standup" hint="Plus open action items">
                <Input
                  id={ids.standup}
                  type="time"
                  value={values.standupTime}
                  onChange={(e) => set("standupTime", e.target.value)}
                  className="w-32"
                />
              </Field>
              <Field id={ids.weeklyDay} label="Weekly summary">
                <div className="flex flex-wrap gap-2">
                  <NativeSelect
                    id={ids.weeklyDay}
                    aria-label="Weekly summary day"
                    value={String(values.weeklyReportDay)}
                    onChange={(e) => set("weeklyReportDay", Number(e.target.value))}
                  >
                    {WEEKDAYS.map((day, i) => (
                      <NativeSelectOption key={day} value={String(i)}>
                        {day}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <Input
                    id={ids.weeklyTime}
                    aria-label="Weekly summary time"
                    type="time"
                    value={values.weeklyReportTime}
                    onChange={(e) => set("weeklyReportTime", e.target.value)}
                    className="w-32"
                  />
                </div>
              </Field>
              <Field id={ids.monthly} label="Monthly wins" hint="On the last day of the month">
                <Input
                  id={ids.monthly}
                  type="time"
                  value={values.monthlyReportTime}
                  onChange={(e) => set("monthlyReportTime", e.target.value)}
                  className="w-32"
                />
              </Field>
              <Field
                id={ids.weekends}
                label="Skip weekends"
                hint="No reminders on Saturday and Sunday"
              >
                <Switch
                  id={ids.weekends}
                  aria-label="Skip weekends"
                  checked={values.skipWeekends}
                  onCheckedChange={(checked) => set("skipWeekends", checked)}
                />
              </Field>
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={!dirty || pending}
                onClick={() => setValues(initial)}
              >
                Reset
              </Button>
              <Button type="submit" disabled={!dirty || pending}>
                {pending ? "Saving…" : "Save settings"}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        <TabsContent value="writing" keepMounted>
          <Card>
            <CardHeader>
              <CardTitle>Writing</CardTitle>
              <CardDescription>How AI-written logs and reports should read.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field id={ids.style} label="Style">
                <Textarea
                  id={ids.style}
                  value={values.writingStyle}
                  maxLength={2000}
                  rows={3}
                  onChange={(e) => set("writingStyle", e.target.value)}
                />
              </Field>
              <Field id={ids.language} label="Language">
                <Input
                  id={ids.language}
                  value={values.outputLanguage}
                  maxLength={50}
                  onChange={(e) => set("outputLanguage", e.target.value)}
                  className="w-48"
                />
              </Field>
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={!dirty || pending}
                onClick={() => setValues(initial)}
              >
                Reset
              </Button>
              <Button type="submit" disabled={!dirty || pending}>
                {pending ? "Saving…" : "Save settings"}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>
      </form>
      <TabsContent value="days-off" keepMounted>
        {daysOff}
      </TabsContent>
      <TabsContent value="privacy" keepMounted>
        {privacy}
      </TabsContent>
      <TabsContent value="usage" keepMounted>
        {usage}
      </TabsContent>
      <TabsContent value="connections" keepMounted>
        {connections}
      </TabsContent>
      <TabsContent value="data" keepMounted>
        {data}
      </TabsContent>
    </Tabs>
  );
}
