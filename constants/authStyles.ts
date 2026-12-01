import { StyleSheet } from "react-native";

// The look of the login screen (app/(auth)/login.tsx), shared by the
// password reset screens so they match it.
export const authStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#efe7d9",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: 32,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    zIndex: 1,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.7)",
  },
  authCard: {
    alignSelf: "center",
    width: "92%",
    maxWidth: 500,
    backgroundColor: "rgba(255,255,255,0.7)",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(98, 74, 62, 0.14)",
    paddingHorizontal: 24,
    paddingVertical: 18,
    shadowColor: "#362d29",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 10,
  },
  formTitle: {
    fontSize: 26,
    fontWeight: "700",
    color: "#4d3a2e",
    marginBottom: 4,
  },
  formSubtitle: {
    fontSize: 14,
    color: "#705d51",
    marginBottom: 16,
    lineHeight: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: "#52443d",
    marginBottom: 4,
  },
  labelSpacing: {
    marginTop: 14,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dccbb4",
    backgroundColor: "rgba(255,255,255,0.76)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#1f2937",
    paddingVertical: 2,
  },
  fieldError: {
    marginTop: 6,
    color: "#b91c1c",
    fontSize: 13,
  },
  errorText: {
    marginTop: 12,
    color: "#b91c1c",
    fontSize: 13,
    textAlign: "center",
  },
  successText: {
    color: "#4d3a2e",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  button: {
    marginTop: 18,
    backgroundColor: "#d57834",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
  },
  centered: {
    alignItems: "center",
    gap: 12,
  },
});
