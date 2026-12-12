package web

import (
	"bytes"
	"errors"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
)

func TestAssetsEmbedAllStaticFilesAndNeverExposeGoSources(t *testing.T) {
	if _, err := os.Stat("embed.go"); err != nil {
		t.Fatalf("expected test working directory to be web/: %v", err)
	}

	// Never embed Go source/test files or a nested web/ prefix.
	for _, forbidden := range []string{"embed.go", "embed_test.go", "web", "web/index.html"} {
		if _, err := fs.Stat(Assets, forbidden); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("fs.Stat(Assets, %q) err = %v, want fs.ErrNotExist", forbidden, err)
		}
	}

	embedded := map[string]struct{}{}
	if err := fs.WalkDir(Assets, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		lower := strings.ToLower(name)
		base := path.Base(lower)
		if strings.HasSuffix(lower, ".go") {
			t.Errorf("embedded Go source file: %s", name)
		}
		if strings.HasPrefix(base, ".") || strings.Contains(lower, "/.") {
			t.Errorf("embedded hidden file: %s", name)
		}
		if strings.Contains(base, "_test.") || strings.Contains(base, ".test.") || strings.Contains(base, ".spec.") {
			t.Errorf("embedded test file: %s", name)
		}
		embedded[name] = struct{}{}
		return nil
	}); err != nil {
		t.Fatalf("walk embedded assets: %v", err)
	}

	diskStatic := map[string]struct{}{}
	if err := filepath.WalkDir(".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		rel := filepath.ToSlash(p)
		if strings.HasSuffix(strings.ToLower(rel), ".go") {
			return nil
		}
		diskStatic[rel] = struct{}{}
		return nil
	}); err != nil {
		t.Fatalf("walk web directory on disk: %v", err)
	}

	// Guard against accidentally matching an empty directory or missing core assets.
	var avatarCount int
	for name := range embedded {
		if strings.HasPrefix(name, "profile-avatars/") && strings.HasSuffix(name, ".webp") {
			avatarCount++
		}
	}
	for _, required := range []string{"index.html", "app.js", "seasons.js", "styles.css", "placeholder.png"} {
		if _, ok := embedded[required]; !ok {
			t.Errorf("missing required embedded asset: %s", required)
		}
	}
	if avatarCount == 0 {
		t.Errorf("expected embedded profile avatars under profile-avatars/*.webp, found none")
	}

	// Enforce exact 1-to-1 completeness and byte identity between disk static assets and Assets.
	embeddedList := sortedKeys(embedded)
	diskList := sortedKeys(diskStatic)
	if !reflect.DeepEqual(embeddedList, diskList) {
		var missing, extra []string
		for _, p := range diskList {
			if _, ok := embedded[p]; !ok {
				missing = append(missing, p)
			}
		}
		for _, p := range embeddedList {
			if _, ok := diskStatic[p]; !ok {
				extra = append(extra, p)
			}
		}
		t.Fatalf("embedded asset set differs from disk web/ static files (missing=%v, extra=%v)", missing, extra)
	}

	for _, rel := range diskList {
		diskBytes, err := os.ReadFile(filepath.FromSlash(rel))
		if err != nil {
			t.Fatalf("read disk asset %s: %v", rel, err)
		}
		embeddedBytes, err := fs.ReadFile(Assets, rel)
		if err != nil {
			t.Fatalf("read embedded asset %s: %v", rel, err)
		}
		if len(embeddedBytes) == 0 {
			t.Errorf("embedded asset %s is empty", rel)
		}
		if !bytes.Equal(embeddedBytes, diskBytes) {
			t.Errorf("embedded asset %s differs from on-disk content", rel)
		}
	}
}

func sortedKeys(items map[string]struct{}) []string {
	out := make([]string, 0, len(items))
	for k := range items {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
