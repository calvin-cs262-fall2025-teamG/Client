import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useCommunities } from "../context/CommunityContext";
import { notify } from "../utils/confirm";
import { toImageInput } from "../utils/imageInput";
import { goBack } from "../utils/navigation";

export default function CreateCommunity() {
  const router = useRouter();
  const { createCommunity } = useCommunities();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // State updates aren't immediate, so a ref stops a quick second tap.
  const savingRef = useRef(false);

  const handlePickPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled) setPhoto(result.assets[0]);
    } catch (error) {
      console.error("Failed to select community photo:", error);
      void notify("Error", "Could not open your photo library.");
    }
  };

  const changeName = (text: string) => {
    setName(text);
    if (nameError && text.trim()) setNameError(null);
  };

  const handleCreate = async () => {
    if (savingRef.current) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Enter a community name");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const data = {
        name: trimmedName,
        description: description.trim() || undefined,
      };
      const created = photo
        ? await createCommunity(data, await toImageInput(photo))
        : await createCommunity(data);
      router.replace({
        pathname: "/community-info",
        params: { id: created.id, name: created.name },
      });
    } catch (error) {
      console.error("Failed to create community:", error);
      void notify("Couldn't create community", "Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => goBack(router)}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="close" size={26} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New community</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* The x is a sibling of the photo button, so the two never nest. */}
          <View style={styles.photoWrap}>
            <TouchableOpacity
              style={styles.photoPicker}
              onPress={handlePickPhoto}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={photo ? "Change photo" : "Add photo (optional)"}
            >
              {photo ? (
                <Image source={{ uri: photo.uri }} style={styles.photo} />
              ) : (
                <Ionicons name="camera-outline" size={34} color="#f97316" />
              )}
            </TouchableOpacity>
            {photo && (
              <TouchableOpacity
                style={styles.removePhoto}
                onPress={() => setPhoto(null)}
                disabled={saving}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
              >
                <Ionicons name="close" size={16} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.photoText}>
            {photo ? "Change photo" : "Add photo (optional)"}
          </Text>

          <Text style={styles.label}>Name</Text>
          <TextInput
            placeholder="Community name (e.g., 'Maple Street')"
            placeholderTextColor="#6b7280"
            value={name}
            onChangeText={changeName}
            style={[styles.input, nameError && styles.inputError]}
            editable={!saving}
            accessibilityLabel="Community name"
          />
          {nameError && <Text style={styles.errorText}>{nameError}</Text>}

          <Text style={styles.label}>Description</Text>
          <TextInput
            placeholder="Description (optional)"
            placeholderTextColor="#6b7280"
            value={description}
            onChangeText={setDescription}
            style={[styles.input, styles.textArea]}
            multiline
            editable={!saving}
            accessibilityLabel="Description"
          />
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.button, saving && styles.buttonDisabled]}
            onPress={() => void handleCreate()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Create community"
            accessibilityState={{ disabled: saving, busy: saving }}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Create community</Text>
            )}
          </TouchableOpacity>
          <Text style={styles.footnote}>
            You&apos;ll be the owner and can approve who joins.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#fff",
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
  },
  headerSpacer: {
    width: 26,
  },
  content: {
    padding: 20,
  },
  photoWrap: {
    alignSelf: "center",
  },
  removePhoto: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#111827",
    borderWidth: 2,
    borderColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
  },
  photoPicker: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  photoText: {
    alignSelf: "center",
    marginTop: 8,
    marginBottom: 20,
    fontSize: 14,
    fontWeight: "600",
    color: "#f97316",
  },
  label: {
    fontSize: 13,
    color: "#6b7280",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#f9fafb",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    color: "#111827",
    marginBottom: 16,
  },
  inputError: {
    borderColor: "#b91c1c",
    marginBottom: 6,
  },
  errorText: {
    fontSize: 13,
    color: "#b91c1c",
    marginBottom: 16,
  },
  textArea: {
    height: 100,
    textAlignVertical: "top",
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    backgroundColor: "#fff",
  },
  button: {
    backgroundColor: "#f97316",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  footnote: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 12,
    color: "#6b7280",
  },
});
