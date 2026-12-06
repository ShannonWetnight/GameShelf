package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

const (
	serverSettingsFilename = "server-settings.json"
	familyPINFilename      = ".family-pin.json"
	familyProfilesFilename = ".family-profiles.json"
	networkKeyFilename     = ".network-key"
	libraryStateFilename   = "library-state.json"
	networkIndexFilename   = "network-index.json"
	libraryHealthFilename  = "library-health.json"
	coversDirName          = "covers"
	networkCoversDirName   = "network-covers"
)

// Application-owned files and directories under settingsHome/dataDir that Wipe
// may stage and remove. Kept alongside path definitions so state ownership and
// Wipe scope stay in sync.
var ownedStateNames = []string{
	serverSettingsFilename,
	familyPINFilename,
	familyProfilesFilename,
	networkKeyFilename,
	libraryStateFilename,
	networkIndexFilename,
	libraryHealthFilename,
	coversDirName,
	networkCoversDirName,
}

func writeTempFile(dir, pattern string, contents []byte, mode os.FileMode) (string, error) {
	file, err := os.CreateTemp(dir, pattern)
	if err != nil {
		return "", err
	}
	name := file.Name()
	if err = file.Chmod(mode); err == nil {
		_, err = file.Write(contents)
	}
	if err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(name)
		return "", err
	}
	return name, nil
}

func atomicWriteFile(path string, contents []byte, mode os.FileMode) error {
	name, err := writeTempFile(filepath.Dir(path), "."+filepath.Base(path)+"-*.tmp", contents, mode)
	if err != nil {
		return err
	}
	if err := os.Rename(name, path); err != nil {
		os.Remove(name)
		return err
	}
	return nil
}

func saveJSONFile(path string, value any, mode os.FileMode) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	return atomicWriteFile(path, append(data, '\n'), mode)
}
