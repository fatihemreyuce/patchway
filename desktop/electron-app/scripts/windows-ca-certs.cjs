// @vscode/windows-ca-certs yerine geçer. Gerçek modül Spectre korumalı Visual C++ kitaplıkları ister.
// Sonuç: dil eklentileri Windows sertifika deposunu okumaz, Node.js'in kendi kök sertifikalarını kullanır.
exports.Crypt32 = class Crypt32 {
    next() {
        return undefined;
    }
    done() {}
};
