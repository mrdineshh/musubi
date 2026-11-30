package com.econz.crm.user;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByFirebaseUid(String firebaseUid);
    Optional<User> findByEmail(String email);
    Optional<User> findByEmailIgnoreCase(String email);
    boolean existsByFirebaseUid(String firebaseUid);
    boolean existsByEmailIgnoreCase(String email);
    List<User> findAllByOrderByNameAsc();
    /** Users holding the given role, oldest account first (used to find the super admin). */
    List<User> findByRole_NameOrderByCreatedAtAsc(String roleName);
    /** How many people holding the role can still sign in. */
    long countByRole_NameAndActiveTrue(String roleName);
}
