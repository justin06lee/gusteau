BIN    := gusteau
PREFIX := $(HOME)/.local/bin

.PHONY: all build install skill update clean

all: build install skill

build:
	bun install --frozen-lockfile
	bun run build

install:
	mkdir -p $(PREFIX)
	install -m 755 dist/$(BIN) $(PREFIX)/$(BIN)
	@echo "installed $(PREFIX)/$(BIN)"

# the agent skill (skill/gusteau), into the global skills of the default harness, through bmo
skill:
	@if command -v bmo >/dev/null; then bmo add $(CURDIR)/skill/gusteau --force --yes; \
	else echo "bmo not found, so the skill was not installed: go install github.com/justin06lee/bmo@latest, then make skill"; fi

update: clean
	rm -f $(PREFIX)/$(BIN)
	$(MAKE) build install skill

clean:
	rm -rf dist
