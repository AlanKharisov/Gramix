package main

import (
	"context"
	"fmt"
	"log"

	firebase "firebase.google.com/go/v4"
	fbauth "firebase.google.com/go/v4/auth"
	"cloud.google.com/go/firestore"
)

var (
	fsClient   *firestore.Client
	authClient *fbauth.Client
)

// initFirebase boots the Firebase Admin SDK using credentials found via
// GOOGLE_APPLICATION_CREDENTIALS. Non-fatal: if init fails, the analyze
// endpoints keep working and only email-verification / password-reset writes
// degrade.
func initFirebase(ctx context.Context) {
	app, err := firebase.NewApp(ctx, nil)
	if err != nil {
		log.Printf("firebase init failed: %v", err)
		return
	}
	client, err := app.Firestore(ctx)
	if err != nil {
		log.Printf("firestore init failed: %v", err)
		return
	}
	fsClient = client

	ac, err := app.Auth(ctx)
	if err != nil {
		log.Printf("firebase auth init failed: %v", err)
	} else {
		authClient = ac
	}
	log.Println("firebase admin ready")
}

func setEmailVerified(ctx context.Context, uid string) error {
	if fsClient == nil {
		return fmt.Errorf("firestore_not_initialized")
	}
	// Update (not Set+MergeAll) — fails if the user doc doesn't exist, so
	// verification links for accounts that were deleted can't resurrect a
	// phantom `users/{uid}` and trigger a garbled onUserCreate alert.
	_, err := fsClient.Collection("users").Doc(uid).Update(ctx, []firestore.Update{
		{Path: "emailVerified", Value: true},
	})
	return err
}

// lookupUIDByEmail finds the Firebase Auth UID for a given email, so the
// password-reset flow can issue tokens without trusting a caller-supplied uid.
func lookupUIDByEmail(ctx context.Context, email string) (string, error) {
	if authClient == nil {
		return "", fmt.Errorf("auth_not_initialized")
	}
	u, err := authClient.GetUserByEmail(ctx, email)
	if err != nil {
		return "", err
	}
	return u.UID, nil
}

func updatePassword(ctx context.Context, uid, newPassword string) error {
	if authClient == nil {
		return fmt.Errorf("auth_not_initialized")
	}
	params := (&fbauth.UserToUpdate{}).Password(newPassword)
	_, err := authClient.UpdateUser(ctx, uid, params)
	return err
}
