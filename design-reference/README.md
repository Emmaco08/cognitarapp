# CogniTara V11 design reference

Start with [appdesign.md](../appdesign.md). The [clarification workflow](../DESIGN_DECISIONS.md) explains how to request a ruling from GPT 6.3 Astra.

Run `python3 check_reference.py` here to validate the published reference, then serve this directory locally as described in the guide. The [test logins](TEST_ACCOUNTS.md) belong to the fictional prototype only.

TTF files in assets/fonts/ui were decompressed from the original variable WOFF2 files with FontTools. They retain the original weights, character maps and advance widths. The supplied font licences apply.

The reference is read-only for app implementers. For authorised reference amendments, maintainers should inspect their diff and regenerate SHA256SUMS from the intended tracked files in this directory, excluding SHA256SUMS itself. The manifest preserves the exact file bytes across operating systems. Test in a clean checkout, including the prototype and inspector. Keep generated captures, local packages and developer files out of the manifest.
