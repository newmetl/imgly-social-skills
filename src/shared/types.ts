export type Variable =
  | { name: string; type: "text" }
  | { name: string; type: "image" };

export type GenerateImageInput = {
  templateId: string;
  text_values: Record<string, string>;
  image_prompts: Record<string, string>;
};

export type Config = {
  licenseKey: string;
  version: "1";
  httpPort: number;
  wizardPort: number;
};

export type TemplateInfo = {
  id: string;
  name: string;
  variables: Variable[];
  editUrl: string;
};
