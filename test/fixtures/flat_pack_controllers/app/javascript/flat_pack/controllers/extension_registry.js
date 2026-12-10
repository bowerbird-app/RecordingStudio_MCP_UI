export async function buildExtensions() {
  const { StarterKit } = await import("@tiptap/starter-kit")
  return [StarterKit]
}
