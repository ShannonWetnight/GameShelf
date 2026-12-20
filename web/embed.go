package web

import "embed"

// Assets embeds static frontend files served by GameShelf.
// Patterns list static asset extensions explicitly so Go source files are never embedded.
//
//go:embed index.html *.css *.js *.png profile-avatars/*.webp
var Assets embed.FS
