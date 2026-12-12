// Package memory keeps sessions and pending sign-ins in the process. A restart forgets them.
package memory

import (
	"sync"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

// Sessions is an in-memory application.SessionStore.
type Sessions struct {
	mu      sync.Mutex
	entries map[string]domain.Session
}

// NewSessions returns an empty session store.
func NewSessions() *Sessions {
	return &Sessions{entries: map[string]domain.Session{}}
}

// Save stores or replaces a session.
func (s *Sessions) Save(session domain.Session) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.entries[session.ID] = session
}

// Get returns a session by id.
func (s *Sessions) Get(id string) (domain.Session, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	session, ok := s.entries[id]
	return session, ok
}

// Update applies fn to a stored session under the lock.
func (s *Sessions) Update(id string, fn func(*domain.Session)) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	session, ok := s.entries[id]
	if !ok {
		return false
	}
	fn(&session)
	s.entries[id] = session
	return true
}

// Delete forgets a session.
func (s *Sessions) Delete(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.entries, id)
}

// Purge forgets every session for which expired answers true.
func (s *Sessions) Purge(expired func(domain.Session) bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, session := range s.entries {
		if expired(session) {
			delete(s.entries, id)
		}
	}
}

// Pending is an in-memory application.PendingStore. It holds a bounded number of sign-ins,
// because starting one takes no authentication.
type Pending struct {
	mu       sync.Mutex
	capacity int
	entries  map[string]domain.PendingSignIn
}

// NewPending returns an empty pending sign-in store holding at most capacity entries.
func NewPending(capacity int) *Pending {
	return &Pending{capacity: capacity, entries: map[string]domain.PendingSignIn{}}
}

// Put remembers a sign-in under its state; it reports false when the store is full.
func (p *Pending) Put(state string, pending domain.PendingSignIn) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.entries) >= p.capacity {
		return false
	}
	p.entries[state] = pending
	return true
}

// Take returns a pending sign-in and forgets it.
func (p *Pending) Take(state string) (domain.PendingSignIn, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	pending, ok := p.entries[state]
	delete(p.entries, state)
	return pending, ok
}

// Purge forgets every pending sign-in for which expired answers true.
func (p *Pending) Purge(expired func(domain.PendingSignIn) bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for state, pending := range p.entries {
		if expired(pending) {
			delete(p.entries, state)
		}
	}
}
