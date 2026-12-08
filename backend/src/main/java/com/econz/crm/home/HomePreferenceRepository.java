package com.econz.crm.home;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface HomePreferenceRepository extends JpaRepository<HomePreference, UUID> {
}
