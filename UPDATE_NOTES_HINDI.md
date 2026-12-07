# NISS Medical Dashboard - Targeted Fix Notes

इस अपडेट में पुराने प्रोजेक्ट की संरचना और Firebase project configuration को बनाए रखा गया है।

## इस अपडेट में बदलाव
1. Inventory Firestore snapshot से आई हुई वही items/history दोबारा Firestore में लिखने का loop रोका गया है। User द्वारा Inventory में बदलाव करने पर ही नया payload save होगा।
2. `clinicInventory/{ownerId}` में उपलब्ध पुराने Inventory document को मौजूदा `hospitals/{hospitalId}/inventory/current` में एक बार non-destructive merge किया जाएगा। मौजूदा Hospital items प्राथमिकता में रहेंगे; पुराने source document को delete नहीं किया जाएगा।
3. Firestore Rules में Hospital-scoped `employees` और `employeeAttendance` paths जोड़े गए हैं। Rules का आधार user द्वारा साझा किया गया working rules pattern है।
4. Employee create flow में Employee ID और password hash save करने वाला मौजूदा flow बरकरार है; कोई Firebase Auth employee account अपने-आप नहीं बनाया जाता।

## जरूरी सीमा
- यदि एक साल पुराना Inventory data `clinicInventory/{ownerId}` के बजाय किसी दूसरी collection/document में है, तो यह update उसे अनुमान से import नहीं करेगा। उस source path की पहचान अलग से करनी होगी।
- Firestore Rules को इस ZIP से अपने-आप deploy नहीं किया गया है। Deploy से पहले Firebase Console में current Rules का backup रखें।
- इस environment में `npm ci` समय सीमा के कारण पूरा नहीं हुआ, इसलिए React production build की सफलता प्रमाणित नहीं है।

## लागू करने का तरीका
1. अपने वर्तमान project folder की पूरी copy/backup बनाएँ।
2. ZIP extract करके project files को अपने working project में replace करें; `.env.local` और Firebase config को अपने existing project से compare करें।
3. पहले `npm start` चलाकर Inventory और Employee Create जाँचें।
4. उसके बाद ही, यदि आपने Rules update करना तय किया हो, Firebase Console में Rules review करके Publish करें या terminal से `firebase deploy --only firestore:rules` चलाएँ।

पुराने Firestore records या source collections को delete नहीं किया जाता।
