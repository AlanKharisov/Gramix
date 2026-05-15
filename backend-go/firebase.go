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

// resolvePublicID maps a Firebase Auth UID to the 7-digit publicId used as the
// Firestore document key under `users/{publicId}`. The mapping is written by
// the client when an account is first migrated/registered.
func resolvePublicID(ctx context.Context, firebaseUID string) (string, error) {
	if fsClient == nil {
		return "", fmt.Errorf("firestore_not_initialized")
	}
	snap, err := fsClient.Collection("firebase_uid_index").Doc(firebaseUID).Get(ctx)
	if err != nil {
		return "", err
	}
	publicID, _ := snap.Data()["publicId"].(string)
	if publicID == "" {
		return "", fmt.Errorf("publicId_missing")
	}
	return publicID, nil
}

func setEmailVerified(ctx context.Context, uid string) error {
	if fsClient == nil {
		return fmt.Errorf("firestore_not_initialized")
	}
	publicID, err := resolvePublicID(ctx, uid)
	if err != nil {
		return err
	}
	// Update (not Set+MergeAll) — fails if the user doc doesn't exist, so
	// verification links for accounts that were deleted can't resurrect a
	// phantom `users/{publicId}` and trigger a garbled onUserCreate alert.
	_, err = fsClient.Collection("users").Doc(publicID).Update(ctx, []firestore.Update{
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

// incrementUserCounter bumps a numeric field on users/{publicId} by 1,
// resolving the publicId from a Firebase Auth UID. Best-effort: errors are
// returned but most callers ignore them so a failed counter never breaks the
// user-facing flow (sending an email, etc).
func incrementUserCounter(ctx context.Context, firebaseUID, fieldPath string) error {
	if fsClient == nil {
		return fmt.Errorf("firestore_not_initialized")
	}
	publicID, err := resolvePublicID(ctx, firebaseUID)
	if err != nil {
		return err
	}
	_, err = fsClient.Collection("users").Doc(publicID).Update(ctx, []firestore.Update{
		{Path: fieldPath, Value: firestore.Increment(1)},
	})
	return err
}

// incrementUserCounterByEmail looks up the Firebase Auth UID for an email and
// then bumps the field. Lets the password-reset endpoint count emails even
// though it never sees a uid directly.
func incrementUserCounterByEmail(ctx context.Context, email, fieldPath string) error {
	uid, err := lookupUIDByEmail(ctx, email)
	if err != nil {
		return err
	}
	return incrementUserCounter(ctx, uid, fieldPath)
}
