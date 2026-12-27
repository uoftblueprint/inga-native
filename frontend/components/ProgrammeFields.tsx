import { StyleSheet, Text, View } from "react-native";

import { SchemaField } from "@/components/SchemaField";
import type { LogSchema } from "@/types/form";

type Props = {
  schema: LogSchema;
  values: Record<string, string | boolean | null>;
  errors: Record<string, string>;
  onChange: (key: string, value: string | boolean) => void;
};

export function ProgrammeFields({ schema, values, errors, onChange }: Props) {
  const entries = Object.entries(schema);
  const fields = [
    ...entries.filter(([key]) => key.trim().toLowerCase() !== "notes"),
    ...entries.filter(([key]) => key.trim().toLowerCase() === "notes"),
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Questions</Text>
      {fields.map(([key, type]) => (
        <SchemaField
          key={key}
          label={key}
          type={type}
          value={values[key] ?? null}
          error={errors[key]}
          onChange={(value) => onChange(key, value)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", alignItems: "center" },
  title: { fontSize: 18, fontWeight: "600", marginTop: 12 },
});
