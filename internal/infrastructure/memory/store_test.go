package memory_test

import (
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/memory"
)

func TestSessionsSaveGetUpdateDelete(t *testing.T) {
	store := memory.NewSessions()
	store.Save(domain.Session{ID: "a", AccessToken: "one"})

	if got, ok := store.Get("a"); !ok || got.AccessToken != "one" {
		t.Fatalf("Get = %+v, %v", got, ok)
	}
	if !store.Update("a", func(s *domain.Session) { s.AccessToken = "two" }) {
		t.Fatal("Update reported a missing session")
	}
	if got, _ := store.Get("a"); got.AccessToken != "two" {
		t.Errorf("update not stored: %q", got.AccessToken)
	}
	if store.Update("missing", func(*domain.Session) {}) {
		t.Error("Update reported an unknown session as present")
	}
	store.Delete("a")
	if _, ok := store.Get("a"); ok {
		t.Error("session survived Delete")
	}
}

func TestSessionsPurgeRemovesOnlyExpired(t *testing.T) {
	store := memory.NewSessions()
	now := time.Now()
	store.Save(domain.Session{ID: "old", CreatedAt: now.Add(-time.Hour)})
	store.Save(domain.Session{ID: "new", CreatedAt: now})

	store.Purge(func(s domain.Session) bool { return now.Sub(s.CreatedAt) >= time.Minute })

	if _, ok := store.Get("old"); ok {
		t.Error("expired session was kept")
	}
	if _, ok := store.Get("new"); !ok {
		t.Error("live session was purged")
	}
}

func TestSessionsAreSafeForConcurrentUse(t *testing.T) {
	store := memory.NewSessions()
	var wg sync.WaitGroup
	for i := range 32 {
		wg.Go(func() {
			id := strconv.Itoa(i % 4)
			store.Save(domain.Session{ID: id})
			store.Update(id, func(s *domain.Session) { s.LastUsedAt = time.Now() })
			store.Get(id)
			store.Purge(func(domain.Session) bool { return false })
			store.Delete(id)
		})
	}
	wg.Wait()
}

func TestPendingTakeWorksOnce(t *testing.T) {
	pending := memory.NewPending(8)
	pending.Put("state", domain.PendingSignIn{Nonce: "n"})

	if got, ok := pending.Take("state"); !ok || got.Nonce != "n" {
		t.Fatalf("Take = %+v, %v", got, ok)
	}
	if _, ok := pending.Take("state"); ok {
		t.Error("a state could be taken twice")
	}
}

func TestPendingRefusesMoreThanItsCapacity(t *testing.T) {
	pending := memory.NewPending(1)
	if !pending.Put("first", domain.PendingSignIn{}) {
		t.Fatal("the first sign-in was refused")
	}
	if pending.Put("second", domain.PendingSignIn{}) {
		t.Error("a sign-in beyond the capacity was accepted")
	}
	pending.Take("first")
	if !pending.Put("third", domain.PendingSignIn{}) {
		t.Error("a freed slot was not reused")
	}
}

func TestPendingPurge(t *testing.T) {
	pending := memory.NewPending(8)
	pending.Put("abandoned", domain.PendingSignIn{Nonce: "old"})
	pending.Put("fresh", domain.PendingSignIn{Nonce: "new"})

	pending.Purge(func(p domain.PendingSignIn) bool { return p.Nonce == "old" })

	if _, ok := pending.Take("abandoned"); ok {
		t.Error("abandoned sign-in was kept")
	}
	if _, ok := pending.Take("fresh"); !ok {
		t.Error("fresh sign-in was purged")
	}
}
