package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

type protectedProfiles struct {
	Version int              `json:"version"`
	Salt    string           `json:"salt"`
	Nonce   string           `json:"nonce"`
	Data    string           `json:"data"`
	Plain   *profileDatabase `json:"plain,omitempty"`
}

func profileBackupKey(header string) (string, error) {
	if header == "" {
		return "", nil
	}
	data, err := base64.StdEncoding.DecodeString(header)
	value := string(data)
	if err != nil || len(data) > 1024 || !utf8.Valid(data) || utf8.RuneCount(data) < 8 || strings.TrimSpace(value) == "" {
		return "", errors.New("Use a backup passphrase of at least 8 characters")
	}
	return value, nil
}

// Complexity applies to new exports. Existing archives keep their original key policy.
func strongBackupPassphrase(value string) bool {
	var upper, lower, number, symbol bool
	for _, char := range value {
		upper = upper || unicode.IsUpper(char)
		lower = lower || unicode.IsLower(char)
		number = number || unicode.Is(unicode.Nd, char)
		symbol = symbol || unicode.IsPunct(char) || unicode.IsSymbol(char)
	}
	return utf8.RuneCountInString(value) >= 8 && upper && lower && number && symbol
}
func profileBackupAEAD(pass string, salt []byte) (cipher.AEAD, error) {
	key, err := pbkdf2.Key(sha256.New, pass, salt, pinIterations, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}
func profileBackupNeedsKey(db *profileDatabase) bool {
	if db.Enabled {
		return true
	}
	for _, p := range db.Profiles {
		if profileRequiresPIN(p) || p.Hash != "" || p.Salt != "" {
			return true
		}
	}
	return false
}

func encodeProfilesBackup(header string) ([]byte, error) {
	pass, err := profileBackupKey(header)
	if err != nil {
		return nil, err
	}
	if pass != "" && !strongBackupPassphrase(pass) {
		return nil, errors.New("Use at least 8 characters, including uppercase, lowercase, a number, and a symbol")
	}
	profileMu.Lock()
	db, err := readProfileDBLocked()
	if err != nil {
		profileMu.Unlock()
		return nil, err
	}
	// Check the exact snapshot being exported, including hidden and inactive profiles.
	if pass == "" && profileBackupNeedsKey(db) {
		profileMu.Unlock()
		return nil, errors.New("Enter a Backup Passphrase to encrypt Family Profiles and PIN verifiers")
	}
	copy := cloneProfileDB(db)
	copy.GuardianNames = map[string]string{}
	if record, recErr := readPINRecord(); recErr == nil && record != nil {
		for _, c := range guardianCredentials(record) {
			name := c.Name
			if name == "" {
				name = strings.Replace(c.ID, "guardian-", "Guardian ", 1)
			}
			copy.GuardianNames[c.ID] = name
		}
	}
	if len(copy.GuardianNames) == 0 {
		copy.GuardianNames = db.GuardianNames
	}
	profileMu.Unlock()
	if pass == "" {
		return json.Marshal(protectedProfiles{Version: 2, Plain: copy})
	}
	data, err := json.Marshal(copy)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, 16)
	if _, err = rand.Read(salt); err != nil {
		return nil, err
	}
	aead, err := profileBackupAEAD(pass, salt)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err = rand.Read(nonce); err != nil {
		return nil, err
	}
	sealed := aead.Seal(nil, nonce, data, []byte("GameShelf Family Profiles v1"))
	return json.Marshal(protectedProfiles{Version: 1, Salt: base64.StdEncoding.EncodeToString(salt), Nonce: base64.StdEncoding.EncodeToString(nonce), Data: base64.StdEncoding.EncodeToString(sealed)})
}
func decodeProfilesBackup(data []byte, header string) (*profileDatabase, error) {
	pass, err := profileBackupKey(header)
	if err != nil {
		return nil, err
	}
	var envelope protectedProfiles
	if len(data) > 48<<20 || json.Unmarshal(data, &envelope) != nil || (envelope.Version != 1 && envelope.Version != 2) {
		return nil, errors.New("Invalid protected family profile backup")
	}
	if envelope.Version == 2 {
		if envelope.Plain == nil {
			return nil, errors.New("Invalid profile backup")
		}
		if err := prepareProfileDB(envelope.Plain); err != nil {
			return nil, err
		}
		return envelope.Plain, nil
	}
	if pass == "" {
		return nil, errors.New("Enter the backup passphrase")
	}
	salt, e1 := base64.StdEncoding.DecodeString(envelope.Salt)
	nonce, e2 := base64.StdEncoding.DecodeString(envelope.Nonce)
	sealed, e3 := base64.StdEncoding.DecodeString(envelope.Data)
	if e1 != nil || e2 != nil || e3 != nil || len(salt) != 16 || len(nonce) != 12 || len(sealed) < 16 || len(sealed) > maxProfileData+16 {
		return nil, errors.New("Invalid protected family profile backup")
	}
	aead, err := profileBackupAEAD(pass, salt)
	if err != nil {
		return nil, err
	}
	plain, err := aead.Open(nil, nonce, sealed, []byte("GameShelf Family Profiles v1"))
	if err != nil {
		return nil, errors.New("Backup passphrase did not match or profile data was changed")
	}
	var db profileDatabase
	if json.Unmarshal(plain, &db) != nil {
		return nil, errors.New("Invalid family profile data")
	}
	if prepareProfileDB(&db) != nil {
		return nil, errors.New("Invalid family profile data")
	}
	return &db, nil
}
