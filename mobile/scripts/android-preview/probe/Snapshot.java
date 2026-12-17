package net.cognitara.mobile.qaprobe;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.graphics.Rect;
import android.os.Bundle;
import android.util.Base64;
import android.util.Xml;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import org.xmlpull.v1.XmlSerializer;

/** Disposable emulator helper. No Activity, network permission, or Cognitara application dependency. */
public final class Snapshot extends Instrumentation {
    private static final String PREVIEW = "net.cognitara.mobile.preview";
    private String nonce;
    private int nodes;

    @Override
    public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        nonce = arguments == null ? null : arguments.getString("snapshot_nonce");
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        result.putString("snapshot_nonce", nonce);
        UiAutomation automation = null;
        try {
            if (nonce == null || !nonce.matches("[0-9a-f]{16}")) {
                throw new IllegalArgumentException("Missing snapshot nonce");
            }
            automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            if (automation == null) {
                throw new IllegalStateException("UiAutomation unavailable");
            }
            // Unlike the stock dump CLI, this never waits for events/animations to go idle.
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            if (root == null || !PREVIEW.contentEquals(root.getPackageName() == null ? "" : root.getPackageName())) {
                result.putString("snapshot_error", "No active Cognitara preview window");
                finish(Activity.RESULT_CANCELED, result);
                return;
            }
            StringWriter buffer = new StringWriter();
            XmlSerializer xml = Xml.newSerializer();
            xml.setOutput(buffer);
            xml.startTag(null, "hierarchy");
            xml.attribute(null, "package", PREVIEW);
            serialize(xml, root, 0);
            xml.endTag(null, "hierarchy");
            xml.flush();
            byte[] bytes = buffer.toString().getBytes(StandardCharsets.UTF_8);
            if (bytes.length > 128 * 1024) {
                throw new IOException("Snapshot exceeded size bound");
            }
            result.putString("snapshot_b64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            finish(Activity.RESULT_OK, result);
        } catch (RuntimeException | IOException e) {
            result.putString("snapshot_error", e.getClass().getSimpleName() + ": " + e.getMessage());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void serialize(XmlSerializer xml, AccessibilityNodeInfo node, int depth) throws IOException {
        if (depth > 24 || nodes++ >= 260 || node.getPackageName() == null || !PREVIEW.contentEquals(node.getPackageName())) {
            return;
        }
        Rect rect = new Rect();
        node.getBoundsInScreen(rect);
        xml.startTag(null, "node");
        xml.attribute(null, "package", PREVIEW);
        xml.attribute(null, "text", safe(node.getText()));
        xml.attribute(null, "content-desc", safe(node.getContentDescription()));
        xml.attribute(null, "visible-to-user", String.valueOf(node.isVisibleToUser()));
        xml.attribute(null, "bounds", "[" + rect.left + "," + rect.top + "][" + rect.right + "," + rect.bottom + "]");
        for (int i = 0; i < node.getChildCount() && nodes < 260; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                serialize(xml, child, depth + 1);
            }
        }
        xml.endTag(null, "node");
    }

    private static String safe(CharSequence value) {
        if (value == null) {
            return "";
        }
        int end = Math.min(value.length(), 240);
        StringBuilder clean = new StringBuilder();
        for (int i = 0; i < end; ) {
            int c = Character.codePointAt(value, i);
            if ((c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || c >= 0x10000) {
                clean.appendCodePoint(c);
            } else if (c == 9 || c == 10 || c == 13) {
                clean.append(' ');
            }
            i += Character.charCount(c);
        }
        return clean.toString();
    }
}
